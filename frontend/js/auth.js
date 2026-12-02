
"use strict";

const authTabs = document.querySelectorAll("[data-auth-tab]");
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");

const authTitle = document.getElementById("authTitle");
const authDescription = document.getElementById("authDescription");
const authMessage = document.getElementById("authMessage");
const authCurrentYear = document.getElementById("authCurrentYear");


// Switch between authentication forms
function setAuthMode(mode) {
    const isLogin = mode === "login";

    loginForm.hidden = !isLogin;
    registerForm.hidden = isLogin;

    authTabs.forEach((tab) => {
        const isActive = tab.dataset.authTab === mode;

        tab.classList.toggle("is-active", isActive);
        tab.setAttribute("aria-selected", String(isActive));
    });

    authTitle.textContent = isLogin
        ? "به پایه‌سفر خوش آمدی"
        : "حساب کاربری بساز";

    authDescription.textContent = isLogin
        ? "برای ادامه مسیر، وارد حساب کاربری خودت شو."
        : "اطلاعاتت را وارد کن و مسیرت را آغاز کن.";

    clearAuthMessage();
}


// Display form feedback
function showAuthMessage(message, type = "error") {
    authMessage.textContent = message;
    authMessage.className = `auth-message is-${type}`;
    authMessage.hidden = false;
}


function clearAuthMessage() {
    authMessage.textContent = "";
    authMessage.className = "auth-message";
    authMessage.hidden = true;
}


// Update the submit button without removing its icon
function setSubmitState(form, isLoading) {
    const button = form.querySelector('[type="submit"]');

    if (!button) {
        return;
    }

    const labelNode = Array.from(button.childNodes).find((node) => {
        return node.nodeType === Node.TEXT_NODE && node.textContent.trim();
    });

    if (!labelNode) {
        button.disabled = isLoading;
        return;
    }

    if (isLoading) {
        if (!button.dataset.originalLabel) {
            button.dataset.originalLabel = labelNode.textContent;
        }

        labelNode.textContent = "در حال ارسال... ";
    } else {
        labelNode.textContent = button.dataset.originalLabel;
    }

    button.disabled = isLoading;
}


// Toggle password visibility
document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
        const input = document.getElementById(
            button.dataset.passwordToggle
        );

        if (!input) {
            return;
        }

        const shouldShow = input.type === "password";

        input.type = shouldShow ? "text" : "password";
        button.textContent = shouldShow ? "مخفی" : "نمایش";

        button.setAttribute(
            "aria-label",
            shouldShow ? "مخفی کردن رمز عبور" : "نمایش رمز عبور"
        );

        button.setAttribute("aria-pressed", String(shouldShow));
    });
});


// Connect authentication tabs
authTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
        setAuthMode(tab.dataset.authTab);
    });
});


// Handle login
loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearAuthMessage();

    if (!loginForm.reportValidity()) {
        return;
    }

    const formData = new FormData(loginForm);

    const credentials = {
        email: formData.get("email").trim(),
        password: formData.get("password")
    };

    setSubmitState(loginForm, true);

    try {
        await window.apiRequest("/api/auth/login", {
            method: "POST",
            body: credentials
        });

        window.location.replace("dashboard.html#/overview");

    } catch (error) {
        showAuthMessage(error.message);
    } finally {
        setSubmitState(loginForm, false);
    }
});


// Handle registration
registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearAuthMessage();

    if (!registerForm.reportValidity()) {
        return;
    }

    const formData = new FormData(registerForm);

    const account = {
        name: formData.get("name").trim(),
        email: formData.get("email").trim(),
        student_number: formData.get("student_number").trim(),
        password: formData.get("password"),
        phone: formData.get("phone").trim()
    };

    if (!account.name) {
        showAuthMessage("نام و نام خانوادگی را وارد کنید.");
        return;
    }

    setSubmitState(registerForm, true);

    try {
        await window.apiRequest("/api/auth/register", {
            method: "POST",
            body: account
        });

        window.location.replace("dashboard.html#/profile");

    } catch (error) {
        showAuthMessage(error.message);
    } finally {
        setSubmitState(registerForm, false);
    }
});


// Set the current year
if (authCurrentYear) {
    authCurrentYear.textContent = new Date().getFullYear();
}
