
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
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                ...(body !== undefined
                    ? { "Content-Type": "application/json" }
                    : {}),
                ...headers
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal
        });
    } catch (error) {
        if (error.name === "AbortError") {
            throw error;
        }

        throw new Error(
            "ارتباط با سامانه برقرار نشد. لطفاً اتصال خود را بررسی کنید."
        );
    }

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error(
            "پاسخ دریافتی از سامانه معتبر نیست."
        );
    }

    if (!response.ok || result.error) {
        throw new Error(
            result.error?.message ||
            "در انجام درخواست مشکلی پیش آمد. لطفاً دوباره تلاش کنید."
        );
    }

    return result.data;
};
