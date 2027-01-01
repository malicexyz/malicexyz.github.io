import { sha256, unseal } from "./labs/frostpaw/crypto.js";

const answer = document.getElementById("answer");
document.getElementById("door").addEventListener("submit", async (event) => {
  event.preventDefault();
  const key = document.getElementById("key").value.trim().toLowerCase();
  const sealed = await (await fetch(new URL("den.json", import.meta.url))).json();
  const prize = await unseal(sealed, "den", await sha256(key));
  if (!prize) {
    answer.textContent = "Nobody answers. Six words, and robots.txt is a good place to start.";
    return;
  }
  const button = new Image(88, 31);
  button.src = prize.button;
  button.alt = "I found the den";
  const save = document.createElement("a");
  save.href = prize.button;
  save.download = "den.png";
  save.append(button);
  answer.style.whiteSpace = "pre-line";
  answer.replaceChildren(prize.text, document.createElement("br"), document.createElement("br"), save);
  document.querySelector(".bubble").textContent = "purrrr";
});
