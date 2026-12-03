for (const form of document.querySelectorAll("form")) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const slot = form.querySelector("p");
    if (slot) slot.textContent = "Stayed on the page.";
  });
}
