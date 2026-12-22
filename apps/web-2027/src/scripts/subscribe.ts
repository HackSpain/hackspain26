import { initBotId } from "botid/client/core";

const ERROR_MESSAGES: Record<string, string> = {
  disposable_email: "Usa un email permanente; no aceptamos emails temporales.",
  invalid_email: "Revisa el email: no parece válido.",
};
const FALLBACK_ERROR = "No se pudo guardar. Inténtalo de nuevo.";
const SUCCESS = "¡Apuntado! Nos vemos en 2027.";

if (!import.meta.env.DEV) {
  initBotId({ protect: [{ method: "POST", path: "/api/subscribe" }] });
}

async function requestSubscription(
  email: FormDataEntryValue | null
): Promise<string | null> {
  try {
    const response = await fetch("/api/subscribe", {
      body: JSON.stringify({ email }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
    if (response.ok) {
      return null;
    }
    const { error } = await response.json();
    return ERROR_MESSAGES[error] ?? FALLBACK_ERROR;
  } catch {
    return FALLBACK_ERROR;
  }
}

const ALERT_MS = 6000;
const alertBox = document.querySelector<HTMLElement>("#subscribe-alert");
let alertTimer = 0;

function hideAlert() {
  window.clearTimeout(alertTimer);
  delete alertBox?.dataset.open;
}

function showAlert(message: string) {
  if (!alertBox) {
    throw new Error("Subscribe alert is missing from the page");
  }
  window.clearTimeout(alertTimer);
  alertBox.textContent = message;
  alertBox.dataset.open = "";
  alertTimer = window.setTimeout(hideAlert, ALERT_MS);
}

for (const form of document.querySelectorAll<HTMLFormElement>(
  "[data-subscribe]"
)) {
  const button = form.querySelector("button");
  const input = form.querySelector("input");
  const status = form.querySelector("[role=status]");
  if (!(button && input && status)) {
    throw new Error("Subscribe form is missing its controls");
  }
  input.addEventListener("input", () => {
    input.removeAttribute("aria-invalid");
    hideAlert();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    hideAlert();
    const error = await requestSubscription(new FormData(form).get("email"));
    button.disabled = false;
    if (error === null) {
      form.dataset.state = "done";
      status.textContent = SUCCESS;
    } else {
      input.setAttribute("aria-invalid", "true");
      showAlert(error);
    }
  });
}
