// ES modules and OAuth require the local HTTP origin, not a file:// document.
if (location.protocol === "file:") {
  const status = document.getElementById("status");
  status.textContent =
    "Para usar Google, abre la vista de prueba en este computador: ";
  const link = document.createElement("a");
  link.href = "http://127.0.0.1:4173/v02/";
  link.textContent = "Abrir RITMO de prueba";
  status.append(link);
}
