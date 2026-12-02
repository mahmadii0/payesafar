
"use strict";

window.apiRequest = async function (path, options = {}) {
    const {
        method = "GET",
        body,
        headers = {},
        signal
    } = options;

    let response;

    try {
        response = await fetch(path, {
            method,
            cache: "no-store",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                ...(body !== undefined
                    ? { "Content-Type": "application/json" }
                    : {}),
                ...headers
            },
            body: body === undefined
                ? undefined
                : JSON.stringify(body),
            signal
        });

    } catch (cause) {
        if (cause.name === "AbortError") {
            throw cause;
        }

        const error = new Error(
            "ارتباط با سامانه برقرار نشد. اتصال خود را بررسی کنید."
        );

        error.status = 0;
        throw error;
    }

    let result = null;

    try {
        const responseText = await response.text();

        if (responseText.trim()) {
            result = JSON.parse(responseText);
        }

    } catch {
        const error = new Error(
            "پاسخ دریافتی از سامانه معتبر نیست."
        );

        error.status = response.status;
        throw error;
    }

    if (!response.ok || result?.error) {
        const error = new Error(
            result?.error?.message ||
            "در انجام درخواست مشکلی پیش آمد. دوباره تلاش کنید."
        );

        error.status = response.status;
        error.code = result?.error?.code || "REQUEST_FAILED";

        if (response.status === 401 && location.pathname.endsWith("dashboard.html")) location.replace("login.html");
        throw error;
    }

    return result?.data ?? result;
};
