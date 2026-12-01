
"use strict";

const appLayout = document.getElementById("appLayout");
const accessState = document.getElementById("accessState");
const accessTitle = document.getElementById("accessTitle");
const accessMessage = document.getElementById("accessMessage");

const viewContainer = document.getElementById("viewContainer");
const pageBreadcrumb = document.getElementById("pageBreadcrumb");

const headerUserName = document.getElementById("headerUserName");
const headerAvatar = document.getElementById("headerAvatar");
const logoutButton = document.getElementById("logoutButton");

const mobileNavigation = document.getElementById("mobileNavigation");
const currentYear = document.getElementById("currentYear");

let currentUser = null;
let activeViewCleanup = null;

const isLocalPreview =
    ["localhost", "127.0.0.1"].includes(location.hostname) &&
    new URLSearchParams(location.search).get("preview") === "1";

const routeConfig = {
    overview: {
        title: "نمای کلی"
    },
    discover: {
        title: "پیدا کردن سفر"
    },
    "create-trip": {
        title: "ثبت سفر"
    },
    "my-trips": {
        title: "سفرهای من"
    },
    requests: {
        title: "درخواست‌های من"
    },
    profile: {
        title: "پروفایل و ترجیحات"
    },
    connection: {
        title: "هماهنگی سفر"
    }
};

window.appContext = {
    get currentUser() {
        return currentUser;
    },

    get isLocalPreview() {
        return isLocalPreview;
    }
};


// Create DOM elements without inserting user-provided HTML
function createElement(tagName, className = "", text = "") {
    const element = document.createElement(tagName);

    if (className) {
        element.className = className;
    }

    if (text) {
        element.textContent = text;
    }

    return element;
}


// Read the current section from the URL
function getCurrentRoute() {
    const path = location.hash.replace(/^#\/?/, "");
    const segments = path.split("/").filter(Boolean);

    return {
        name: segments[0] || "overview",
        segments
    };
}


// Update active navigation links
function updateNavigation(routeName) {
    document.querySelectorAll("[data-route-link]").forEach((link) => {
        const isActive = link.dataset.routeLink === routeName;

        link.classList.toggle("is-active", isActive);

        if (isActive) {
            link.setAttribute("aria-current", "page");
        } else {
            link.removeAttribute("aria-current");
        }
    });
}


function updateBreadcrumb(routeName) {
    const title = routeConfig[routeName]?.title || "فضای کاری";

    pageBreadcrumb.textContent = `فضای شخصی / ${title}`;
}


// Format dates in the university's time zone
function formatDate(value) {
    if (!value) {
        return "";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return new Intl.DateTimeFormat("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Tehran"
    }).format(date);
}


function extractCollection(payload, key) {
    if (Array.isArray(payload)) {
        return payload;
    }

    const candidates = [
        payload?.[key],
        payload?.items,
        payload?.results,
        payload?.data?.[key],
        payload?.data
    ];

    return candidates.find(Array.isArray) || [];
}


function getDestination(trip) {
    return trip?.destination_city ||
        trip?.destination_text ||
        "مقصد مشخص‌نشده";
}


function getStatusInfo(status, type) {
    const tripStatuses = {
        active: ["فعال", "status-active"],
        closed: ["بسته‌شده", "status-closed"]
    };

    const requestStatuses = {
        pending: ["در انتظار پاسخ", "status-pending"],
        accepted: ["پذیرفته‌شده", "status-accepted"],
        rejected: ["ردشده", "status-rejected"]
    };

    const statuses = type === "request"
        ? requestStatuses
        : tripStatuses;

    const result = statuses[status];

    return result
        ? { label: result[0], className: result[1] }
        : { label: "ثبت‌شده", className: "status-default" };
}


// Build local sample activities for interface review
function getPreviewActivities() {
    const now = Date.now();

    const trips = [
        {
            type: "inter_city",
            role: "driver",
            destination_city: "اصفهان",
            created_at: new Date(now - 86400000).toISOString(),
            departure_at: new Date(now + 86400000).toISOString(),
            status: "active"
        }
    ];

    const requests = [
        {
            created_at: new Date(now - 3600000).toISOString(),
            status: "pending",
            trip: {
                destination_city: "شیراز"
            }
        }
    ];

    return [
        ...trips.map((trip) => ({
            type: "trip",
            title: `سفر به ${getDestination(trip)}`,
            description: `${trip.type === "inter_city" ? "سفر بین‌شهری" : "سفر درون‌شهری"} · ${trip.role === "driver" ? "راننده" : "مسافر"}`,
            date: trip.created_at,
            status: trip.status
        })),
        ...requests.map((request) => ({
            type: "request",
            title: "درخواست هم‌سفری",
            description: "برای سفر به شیراز",
            date: request.created_at,
            status: request.status
        }))
    ].sort((a, b) => new Date(b.date) - new Date(a.date));
}


// Build an activity row safely
function createActivityItem(activity) {
    const item = createElement("li", "activity-item");

    const marker = createElement("span", "activity-marker");

    if (activity.type === "request") {
        marker.classList.add("is-request");
    }

    const description = createElement("div", "activity-description");

    description.append(
        createElement("strong", "", activity.title),
        createElement("p", "", activity.description)
    );

    const meta = createElement("div", "activity-meta");

    const date = createElement(
        "span",
        "activity-date",
        formatDate(activity.date) || "زمان ثبت نامشخص"
    );

    const statusInfo = getStatusInfo(activity.status, activity.type);

    const status = createElement(
        "span",
        `activity-status ${statusInfo.className}`,
        statusInfo.label
    );

    meta.append(date, status);
    item.append(marker, description, meta);

    return item;
}


// Render the dashboard overview
async function renderOverview() {
    viewContainer.replaceChildren();

    const heading = createElement("section", "overview-heading");
    const headingContent = createElement("div");
    const title = createElement("h1");

    title.append("سلام، ");

    title.append(
        createElement(
            "span",
            "",
            currentUser?.name?.trim() || "هم‌سفر"
        )
    );

    headingContent.append(
        createElement("span", "overview-kicker", "فضای شخصی پایه‌سفر"),
        title,
        createElement(
            "p",
            "",
            "مسیرهای پیش رو و فعالیت‌هایت را از اینجا مدیریت کن."
        )
    );

    const date = createElement(
        "span",
        "overview-date",
        new Intl.DateTimeFormat("fa-IR", {
            dateStyle: "full",
            timeZone: "Asia/Tehran"
        }).format(new Date())
    );

    heading.append(headingContent, date);

    const actionPanel = createElement("section", "overview-action-panel");
    const intro = createElement("div", "action-panel-intro");

    intro.append(
        createElement("span", "", "انتخاب با توست"),
        createElement("h2", "", "امروز مسیرت را چطور آغاز می‌کنی؟"),
        createElement(
            "p",
            "",
            "سفرهای فعال را بررسی کن یا مسیر خودت را ثبت کن و برای همراهی، هم‌سفر پیدا کن."
        )
    );

    const links = createElement("div", "action-panel-links");

    const findLink = createElement(
        "a",
        "overview-action-link action-find"
    );

    findLink.href = "#/discover";

    const findIcon = createElement("span", "overview-action-icon");
    findIcon.textContent = "⌕";

    const findCopy = createElement("span", "overview-action-copy");
    findCopy.append(
        createElement("strong", "", "پیدا کردن سفر"),
        createElement("small", "", "مسیرهای فعال را بررسی کن")
    );

    const findArrow = createElement(
        "span",
        "overview-action-arrow",
        "←"
    );

    findLink.append(findIcon, findCopy, findArrow);

    const createLink = createElement(
        "a",
        "overview-action-link action-create"
    );

    createLink.href = "#/create-trip";

    const createIcon = createElement("span", "overview-action-icon");
    createIcon.textContent = "+";

    const createCopy = createElement("span", "overview-action-copy");
    createCopy.append(
        createElement("strong", "", "ثبت سفر"),
        createElement("small", "", "هم‌سفران مسیرت را پیدا کن")
    );

    const createArrow = createElement(
        "span",
        "overview-action-arrow",
        "←"
    );

    createLink.append(createIcon, createCopy, createArrow);

    links.append(findLink, createLink);
    actionPanel.append(intro, links);

    const activitySection = createElement("section", "overview-activity");
    const activityHeading = createElement("div", "activity-heading");
    const headingText = createElement("div");

    headingText.append(
        createElement("span", "", "ردپای مسیرهای تو"),
        createElement("h2", "", "فعالیت‌های من")
    );

    const count = createElement("span", "activity-count", "در حال دریافت");

    activityHeading.append(headingText, count);

    const state = createElement(
        "div",
        "activity-state",
        "در حال دریافت فعالیت‌ها..."
    );

    state.setAttribute("role", "status");
    state.setAttribute("aria-live", "polite");

    const list = createElement("ol", "activity-list");
    list.hidden = true;

    activitySection.append(activityHeading, state, list);
    viewContainer.append(heading, actionPanel, activitySection);

    let activities;

    if (isLocalPreview) {
        activities = getPreviewActivities();
    } else {
        const results = await Promise.allSettled([
            window.apiRequest("/api/me/trips"),
            window.apiRequest("/api/me/requests")
        ]);

        const trips = results[0].status === "fulfilled"
            ? extractCollection(results[0].value, "trips")
            : [];

        const requests = results[1].status === "fulfilled"
            ? extractCollection(results[1].value, "requests")
            : [];

        if (
            results[0].status === "rejected" &&
            results[1].status === "rejected"
        ) {
            state.textContent = "دریافت فعالیت‌ها امکان‌پذیر نیست.";
            count.textContent = "نامشخص";
            return;
        }

        activities = [
            ...trips.map((trip) => ({
                type: "trip",
                title: `سفر به ${getDestination(trip)}`,
                description: `${trip.type === "inter_city" ? "سفر بین‌شهری" : "سفر درون‌شهری"} · ${trip.role === "driver" ? "راننده" : "مسافر"}`,
                date: trip.created_at || trip.departure_at,
                status: trip.status
            })),
            ...requests.map((request) => ({
                type: "request",
                title: "درخواست هم‌سفری",
                description: "درخواست ارسال‌شده برای هم‌سفری",
                date: request.created_at,
                status: request.status
            }))
        ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    }

    state.replaceChildren();

    if (!activities.length) {
        state.append(
            createElement("strong", "", "هنوز فعالیتی ثبت نکرده‌ای."),
            createElement(
                "p",
                "",
                "اولین سفر یا درخواست هم‌سفری خودت را آغاز کن."
            )
        );

        count.textContent = "بدون فعالیت";
        return;
    }

    activities.forEach((activity) => {
        list.append(createActivityItem(activity));
    });

    count.textContent = `${activities.length.toLocaleString("fa-IR")} فعالیت`;

    state.hidden = true;
    list.hidden = false;
}


// Update profile information in the header
function updateHeader(profile) {
    const name = profile?.name?.trim() || "هم‌سفر";

    headerUserName.textContent = name;
    headerAvatar.textContent = Array.from(name)[0] || "ه";
}


// Update access error state
function showAccessState(title, message) {
    appLayout.hidden = true;
    mobileNavigation.hidden = true;
    accessState.hidden = false;

    accessTitle.textContent = title;
    accessMessage.textContent = message;
}


// Render the selected section
function renderRoute() {
    const { name, segments } = getCurrentRoute();
    const route = routeConfig[name] ? name : "overview";

    if (activeViewCleanup) {
        activeViewCleanup();
        activeViewCleanup = null;
    }

    updateNavigation(route);
    updateBreadcrumb(route);

    if (route === "overview") {
        renderOverview();
        return;
    }

    if (route === "discover" && window.discoverView) {
        activeViewCleanup = window.discoverView.render(
            viewContainer,
            window.appContext
        );

        return;
    }

    if (route === "connection" && window.connectionView) {
        activeViewCleanup = window.connectionView.render(
            viewContainer,
            segments[1],
            window.appContext
        );

        return;
    }

    viewContainer.replaceChildren();

    const panel = createElement("section", "route-placeholder");

    panel.append(
        createElement("span", "", "فضای کاری پایه‌سفر"),
        createElement("h1", "", routeConfig[route].title),
        createElement(
            "p",
            "",
            "این بخش در مراحل بعدی توسعه و تکمیل می‌شود."
        )
    );

    viewContainer.append(panel);
}


// Initialize a local interface review without connecting to authentication
function initializeLocalPreview() {
    currentUser = {
        id: "local-preview-user",
        name: "دانشجو"
    };

    updateHeader(currentUser);

    appLayout.hidden = false;
    mobileNavigation.hidden = false;
    accessState.hidden = true;
    logoutButton.hidden = true;

    if (!location.hash) {
        history.replaceState(
            null,
            "",
            `${location.pathname}${location.search}#/overview`
        );
    }

    renderRoute();
}


// Verify authentication before displaying personal information
async function initializeDashboard() {
    appLayout.hidden = true;
    mobileNavigation.hidden = true;
    accessState.hidden = true;
    logoutButton.hidden = true;

    if (isLocalPreview) {
        initializeLocalPreview();
        return;
    }

    try {
        const profile = await window.apiRequest("/api/me");

        currentUser = profile?.user || profile;

        if (!currentUser || !currentUser.id) {
            throw new Error("اطلاعات حساب کاربری قابل شناسایی نیست.");
        }

        updateHeader(currentUser);

        appLayout.hidden = false;
        mobileNavigation.hidden = false;
        logoutButton.hidden = false;

        if (!location.hash) {
            history.replaceState(
                null,
                "",
                `${location.pathname}#/overview`
            );
        }

        renderRoute();

    } catch (error) {
        if (error.status === 401) {
            window.location.replace("login.html");
            return;
        }

        showAccessState(
            "فضای شخصی بارگذاری نشد",
            error.message || "ارتباط با سامانه برقرار نیست."
        );
    }
}


// End the authenticated session
logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "در حال خروج...";

    try {
        await window.apiRequest("/api/auth/logout", {
            method: "POST"
        });

        window.location.replace("login.html");

    } catch (error) {
        logoutButton.disabled = false;
        logoutButton.textContent = "خروج";

        showAccessState("خروج انجام نشد", error.message);
    }
});


window.addEventListener("hashchange", renderRoute);

currentYear.textContent = new Date().getFullYear();

initializeDashboard();
