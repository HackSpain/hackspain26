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

/** Resolves to null once saved, or to the error code. */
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
    return String(error);
  } catch {
    return "network";
  }
}

const alertBox = document.querySelector<HTMLElement>("#subscribe-alert");

function hideAlert() {
  delete alertBox?.dataset.open;
}

function showAlert(message: string) {
  if (!alertBox) {
    throw new Error("Subscribe alert is missing from the page");
  }
  alertBox.textContent = message;
  alertBox.dataset.open = "";
}

// It stays until the visitor moves on, however long reading it takes.
document.addEventListener("pointerdown", hideAlert);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    hideAlert();
  }
});

for (const form of document.querySelectorAll<HTMLFormElement>(
  "[data-subscribe]"
)) {
  const button = form.querySelector("button");
  const input = form.querySelector("input");
  const status = form.querySelector<HTMLElement>("[role=status]");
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
      // Disabling the button dropped keyboard focus; hand it to what matters now.
      status.focus();
      return;
    }
    const message = ERROR_MESSAGES[error];
    if (message) {
      input.setAttribute("aria-invalid", "true");
      input.focus();
    } else {
      button.focus();
    }
    showAlert(message ?? FALLBACK_ERROR);
  });
}
