---
title: Reversing the Apollo Twin X USB
description: Firmware, FPGA registers and DSP protocol of a Universal Audio interface, opened up in Ghidra.
image: /assets/img/card/apollo.png
---
The Apollo Twin X USB is a high-end audio interface from Universal Audio. The software shows you 10 recording channels. The USB driver says there are 24.

![A man at a desk, one hand on the knob of an audio interface and the other on a laptop]({{ '/assets/img/apollo/intro.jpg' | relative_url }})
*another one*

So I went after the missing 14. That meant talking to the driver from Python, pulling the firmware apart in Ghidra and mapping the FPGA registers one by one.

Spoiler: nobody is hiding a better interface from you. The trip was still worth it.

## What's in the box

```text
        +------------------+
        |        PC        |
        |    UA Console    |
        +------------------+
                 ^
                 | USB
                 v
        +------------------+
        |   Cypress FX3    |
        |  runs "Aldrin"   |
        +------------------+
                 ^
                 | GPIF II
                 v
+-------+   +----------+   +-------+
| DSP 0 |<->|   FPGA   |<->| DSP 1 |
+-------+   +----------+   +-------+
                 ^
                 | audio
                 v
             ADC / DAC
```

- **Cypress FX3**: the USB controller, an ARM core with 512 KB of SRAM. It runs a firmware called "Aldrin".
- **FPGA**: routes all the audio, from 44.1 to 192 kHz.
- **Two SHARC DSPs** from Analog Devices: they run the UAD plugins.

## Asking the driver nicely

The driver has an API, exposed by `uausbaudioapi_x64.dll`. Python and `ctypes` are enough to call it without going through UA Console:

```python
from ctypes import *

dll = WinDLL("uausbaudioapi_x64.dll")

count = c_uint32()
dll.TUSBAUDIO_EnumerateDevices()
dll.TUSBAUDIO_GetDeviceCount(byref(count))   # 1

handle = c_void_p()
dll.TUSBAUDIO_OpenDeviceByIndex(0, byref(handle))

for i in range(24):
    buf = create_string_buffer(256)
    # direction 1 = record
    if dll.TUSBAUDIO_GetChannelIdString(handle, 1, i, buf, 256) == 0:
        print(i, buf.value.decode())
```

All 24 answer, from `chan_i_0000` to `chan_i_0023`. The extra ones are internal: DSP returns and mix buses.

The count depends on the sample rate, and USB and the FPGA don't agree on it:

| Sample rate | Playback | Record (USB) | Record (FPGA) |
|---|---|---|---|
| 44.1 / 48 kHz | 10 | 24 | 22 |
| 88.2 / 96 kHz | 10 | 18 | 16 |
| 176.4 / 192 kHz | 6 | 10 | 8 |

There are always 2 more on the USB side. My guess is padding for alignment, but I haven't proved it.

## Getting the firmware

No soldering needed: the firmware ships with Universal Audio's installer. It's a Cypress boot image, so it starts with the magic `CY`. It has four sections:

| Section | Address | Bytes | Content |
|---|---|---|---|
| boot | `0x00000100` | 8,744 | Interrupt vectors |
| code1 | `0x40003000` | 65,536 | Main code |
| code2 | `0x40013000` | 48,896 | More code |
| data | `0x40030000` | 22,528 | Data and tables |

The strings give away the rest: "Aldrin" v1.3 build 3, compiled on 23 September 2024 at 16:53:16. The entry point is `0x400118A0`.

![Meme headline: Kanye Scores 106 Points Against Wheelchair Basketball Team]({{ '/assets/img/apollo/kanye.jpg' | relative_url }})
*when the firmware is shipped with debug strings*

## Into Ghidra

I loaded it as `ARM:LE:32:v7` at `0x40003000`. The ARM926EJ-S is really an ARMv5 core, but Ghidra coped fine and found 331 functions.

![ARM listing of the firmware's error handler in Ghidra]({{ '/assets/img/apollo/overview.png' | relative_url }})
*The error handler. It logs a critical error, then loops forever. Relatable.*

### 17 commands

`FUN_40007e40` is the heart of it. It takes the commands sent by the PC and dispatches them through a jump table:

![Start of the UAD2 command dispatcher in Ghidra]({{ '/assets/img/apollo/dispatch.png' | relative_url }})
*`cmp param_1,#0x10`, then a jump table: commands 0 to 16.*

```c
switch (command) {
  case 0:  GET_VERSION
  case 1:  SET_DIAG_FLAGS
  case 2:  GET_DIAG_FLAGS
  case 3:  WRITE_REG_SPACE        // write FPGA registers
  case 4:  READ_REG_SPACE         // read FPGA registers
  case 5:  SET_SAMPLE_RATE
  case 6:  GET_DEVICE_INFO
  case 7:  SET_CLOCK_SOURCE
  case 8:  GET_STREAM_INFO
  case 9:  RESET                  // conditional reboot
  case 10: GET_CHANNEL_INFO
  case 11: DUMP_DEBUG
  case 12: SET_INPUT_LATENCY
  case 13: SET_OUTPUT_LATENCY
  case 14: GET_CONST_1
  case 15: GET_CONST_2
  case 16: GET_SETTINGS_READBACK  // dump the whole config
}
```

Commands 3 and 4 are the fun ones: they let the PC read and write FPGA registers.

### The channel count is hardcoded

This is command 6, `GET_DEVICE_INFO`:

![Decompiled GET_DEVICE_INFO, with 0x16 and 10 written as constants]({{ '/assets/img/apollo/device-info.png' | relative_url }})
*`param_1[4] = 0x16` and `param_1[5] = 10`: 22 in, 10 out.*

The firmware doesn't work these numbers out or read them from anywhere. They are constants in the code. The function that starts the audio does the same thing for each sample rate:

![Decompiled FPGA connect function, choosing channel counts by sample rate]({{ '/assets/img/apollo/fpga-connect.png' | relative_url }})
*`FUN_400052a8`, before cleanup.*

```c
void FpgaConnect(void) {
    int rate = *sample_rate_index;

    if (rate < 3) {                  // 44.1 / 48 kHz
        FpgaWriteReg(0x0C06, 10);    // playback
        FpgaWriteReg(0x0C07, 22);    // record
    } else if (rate < 5) {           // 88.2 / 96 kHz
        FpgaWriteReg(0x0C06, 10);
        FpgaWriteReg(0x0C07, 16);
    } else {                         // 176.4 / 192 kHz
        FpgaWriteReg(0x0C06, 6);
        FpgaWriteReg(0x0C07, 8);
    }

    errors = FpgaReadReg(0x0C03);
}
```

## Mapping the FPGA

The firmware calls `FpgaWriteReg` 26 times. To know what each register does, you follow every call, then you do the same for `FpgaReadReg`.

<p><picture><source media="(prefers-reduced-motion: reduce)" srcset="{{ '/assets/img/apollo/fanum.png' | relative_url }}"><img src="{{ '/assets/img/apollo/fanum.gif' | relative_url }}" width="320" height="317" loading="lazy" alt="Fanum throws a plate of broccoli and everything explodes"></picture>
<em>tfw you have to follow all 26 of them</em></p>

But in the end, you get a map:

| Register | Name | R/W | What it does |
|---|---|---|---|
| `0x0060` | DSP0_CTRL | R/W | `0x10` configure, `0x81` enable on EP1, `0x800` debug dump |
| `0x0070` | DSP1_CTRL | R/W | Same, with `0x82` to enable on EP2 |
| `0x0800` | SETTINGS_BASE | R | Start of the settings and mixer space, 496 DWORDs |
| `0x080B` | HANDSHAKE | W | Gets `0x0ACECAFE` when audio attaches |
| `0x080C` | NOTIFICATION | R/W | Interrupt flags, write 0 to acknowledge |
| `0x081D` | CLOCK_RATE | R/W | Rate in bits 0-7, clock source in bits 8-15 |
| `0x081F` | CLOCK_INFO | R | Timing and sync |
| `0x0821` | RATE_PARAMS | R | Parameters of the current rate |
| `0x0C02` | RESET_CTRL | W | `0x0F` then `0x1E` at boot |
| `0x0C03` | ERROR_STATUS | R | Error flags |
| `0x0C05` | CONFIG1 | W | Gets `0x000300FE` at init |
| `0x0C06` | PLAY_CHANNELS | W | Active playback channels |
| `0x0C07` | REC_CHANNELS | W | Active record channels |
| `0x0C08` | COMMAND | W | `1` connect audio, `4` set clock and rate |
| `0x0C09` | INT_MASK | W | `0xFFFF`, everything on |
| `0x0C0A` | INT_STATUS | R | Read in the main loop |
| `0x0C0B` | CONFIG2 | W | Gets `0x44` at init |

The names are mine, based on what the code does with each one. Yes, the handshake really is `0x0ACECAFE`.

The debug strings helped a lot. Thank you, whoever left them in:

![FPGA debug strings in the firmware]({{ '/assets/img/apollo/fpga-strings.png' | relative_url }})
*Function names, for free.*

Each access is a 12-byte packet sent over DMA:

| | DWORD 0 | DWORD 1 | DWORD 2 |
|---|---|---|---|
| **Write** | seq, magic | register | value |
| **Read** | seq, magic | register | number of DWORDs |

The sequence number sits in bits 16 to 23. One packet can write up to 32 DWORDs or read up to 62, and the firmware waits 100 ms for a reply.

## Waking up the DSPs

Each DSP gets its own pair of USB endpoints: `1` and `0x81` for DSP 0, `2` and `0x82` for DSP 1. There is also a multiplexed mode, going by the strings:

![DSP debug strings in the firmware]({{ '/assets/img/apollo/dsp-strings.png' | relative_url }})
*"DSP multiplexed command".*

`FUN_4000752c` switches them on:

![ARM listing of the DSP init sequence]({{ '/assets/img/apollo/dsp-init.png' | relative_url }})
*`FUN_40006b30` writes a register, `FUN_40006d30` reads one.*

```c
FpgaWriteReg(0x0C05, 0x000300FE);
FpgaWriteReg(0x0C0B, 0x44);

FpgaWriteReg(0x60, 0x10);     // DSP 0: configure
FpgaReadReg(0x60);
FpgaWriteReg(0x60, 0x81);     // DSP 0: enable on EP1

FpgaWriteReg(0x70, 0x10);     // DSP 1: configure
FpgaReadReg(0x70);
FpgaWriteReg(0x70, 0x82);     // DSP 1: enable on EP2

errors = FpgaReadReg(0x0C03);
```

After that, the FX3 just passes DSP commands through, from USB to the FPGA to the DSPs. I found no plugin checks in its firmware: all 17 commands are about hardware. I didn't look at the code running on the DSPs themselves.

## The license

The driver keeps its license in the Windows registry:

```text
HKLM\SYSTEM\CurrentControlSet\Services\uausbaudio\ParametersDriver\License

features      03 00 00 00 00 00 00 00   bits 0 and 1 set
restrictions  00 00 00 00 00 00 00 00   none
options       0x10C
version       327730                    5.50
salt          8 bytes
tag           32 bytes                  signature?
```

A salt next to a 32-byte tag looks like a cryptographic signature, there to stop you from editing `features` by hand. I don't know which algorithm it is: nothing in the DLL or the firmware names one.

The DLL does check it, going by its error codes: `TSTATUS_INVALID_LICENSE_DATA`, `TSTATUS_LICENSE_CHECK_FAILED` and `TSTATUS_NOT_SUPPORTED_BY_LITE_VERSION`. So some features depend on your license tier. Where each UAD plugin gets authorized, I haven't found. It could be UA Console, UA's servers or the DSPs.

## So, is it held back?

Not really. The FPGA records 22 channels and you see 10. The other 12 are internal buses that most people would never use, so UA doesn't show them.

What stands in the way:

- **The channel counts**, set by the firmware. Changing those constants means flashing a modified one.
- **The license**, checked by the driver and probably signed.

One door is still open: `REC_CHANNELS` is a register, and command 3 writes registers. It's not even a big job, I just couldn't be bothered, so I stopped there. I only read things, and nothing on the device was modified.

## Tools

- **Ghidra** for the firmware
- **Python and ctypes** to talk to the driver

*For educational purposes. Apollo Twin X is a trademark of Universal Audio, who have nothing to do with this post.*
