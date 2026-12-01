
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

const routeConfig = {
    overview: {
        title: "نمای کلی",
        description: "مدیریت فعالیت‌ها و مسیرهای پیش رو."
    },
    discover: {
        title: "پیدا کردن سفر",
        description: "بررسی سفرهای فعال و پیدا کردن هم‌سفر."
    },
    "create-trip": {
        title: "ثبت سفر",
        description: "ساخت سفر جدید و ایجاد لابی همراهان."
    },
    "my-trips": {
        title: "سفرهای من",
        description: "مدیریت سفرها و ظرفیت همراهان."
    },
    requests: {
        title: "درخواست‌های من",
        description: "پیگیری درخواست‌های هم‌سفری."
    },
    profile: {
        title: "پروفایل و ترجیحات",
        description: "مدیریت اطلاعات و سبک سفر."
    }
};


// Create DOM elements without injecting user-provided HTML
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


// Create lightweight SVG icons
function createIcon(type, className = "") {
    const namespace = "http://www.w3.org/2000/svg";

    const svg = document.createElementNS(namespace, "svg");

    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");

    if (className) {
        svg.setAttribute("class", className);
    }

    if (type === "search") {
        const circle = document.createElementNS(namespace, "circle");
        circle.setAttribute("cx", "10.8");
        circle.setAttribute("cy", "10.8");
        circle.setAttribute("r", "6.8");

        const path = document.createElementNS(namespace, "path");
        path.setAttribute("d", "M16 16L21 21");

        svg.append(circle, path);

    } else if (type === "plus") {
        const path = document.createElementNS(namespace, "path");
        path.setAttribute("d", "M12 5V19M5 12H19");

        svg.append(path);

    } else if (type === "arrow") {
        const path = document.createElementNS(namespace, "path");
        path.setAttribute("d", "M16 10H4M4 10L9 5M4 10L9 15");

        svg.append(path);
    }

    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");

    return svg;
}


// Read the current route from the URL hash
function getCurrentRoute() {
    const path = location.hash.replace(/^#\/?/, "");
    const segments = path.split("/").filter(Boolean);

    return {
        name: segments[0] || "overview",
        segments
    };
}


// Update the active navigation item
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
    const route = routeConfig[routeName];

    pageBreadcrumb.textContent = `فضای شخصی / ${route?.title || "بخش موردنظر"}`;
}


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


// Support the collection formats used by the API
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


// Translate request and trip states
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


// Build an action link for the overview
function createActionLink(route, type, title, description, iconName) {
    const link = createElement(
        "a",
        `overview-action-link action-${type}`
    );

    link.href = `#/${route}`;

    const icon = createElement("span", "overview-action-icon");
    icon.append(createIcon(iconName));

    const copy = createElement("span", "overview-action-copy");

    copy.append(
        createElement("strong", "", title),
        createElement("small", "", description)
    );

    const arrow = createElement("span", "overview-action-arrow");
    arrow.append(createIcon("arrow"));

    link.append(icon, copy, arrow);

    return link;
}


// Render the user's activity overview
function renderOverview() {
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

    links.append(
        createActionLink(
            "discover",
            "find",
            "پیدا کردن سفر",
            "مسیرهای فعال را بررسی کن",
            "search"
        ),
        createActionLink(
            "create-trip",
            "create",
            "ثبت سفر",
            "هم‌سفران مسیرت را پیدا کن",
            "plus"
        )
    );

    actionPanel.append(intro, links);

    const activitySection = createElement("section", "overview-activity");
    const activityHeading = createElement("div", "activity-heading");
    const headingText = createElement("div");

    headingText.append(
        createElement("span", "", "ردپای مسیرهای تو"),
        createElement("h2", "", "فعالیت‌های من")
    );

    const count = createElement("span", "activity-count", "در حال دریافت");
    count.id = "activityCount";

    activityHeading.append(headingText, count);

    const state = createElement(
        "div",
        "activity-state",
        "در حال دریافت فعالیت‌ها..."
    );

    state.id = "activityState";
    state.setAttribute("role", "status");
    state.setAttribute("aria-live", "polite");

    const list = createElement("ol", "activity-list");
    list.id = "activityList";
    list.hidden = true;

    const retryButton = createElement(
        "button",
        "activity-retry",
        "تلاش دوباره"
    );

    retryButton.id = "retryActivity";
    retryButton.type = "button";
    retryButton.hidden = true;
    retryButton.addEventListener("click", loadActivities);

    activitySection.append(activityHeading, state, list, retryButton);

    viewContainer.append(heading, actionPanel, activitySection);

    loadActivities();
}


// Combine trips and requests into one timeline
function buildActivities(trips, requests) {
    const tripActivities = trips.map((trip) => ({
        type: "trip",
        title: `سفر به ${getDestination(trip)}`,
        description:
            `${trip.type === "inter_city" ? "سفر بین‌شهری" : "سفر درون‌شهری"} · ` +
            `${trip.role === "driver" ? "راننده" : "مسافر"}`,
        date: trip.created_at || trip.departure_at,
        status: trip.status
    }));

    const requestActivities = requests.map((request) => {
        const trip = request.trip || request.Trip || {};

        const destination = trip.destination_city || trip.destination_text;

        return {
            type: "request",
            title: "درخواست هم‌سفری",
            description: destination
                ? `برای سفر به ${getDestination(trip)}`
                : "درخواست ارسال‌شده برای هم‌سفری",
            date: request.created_at,
            status: request.status
        };
    });

    return [...tripActivities, ...requestActivities].sort((a, b) => {
        return new Date(b.date || 0) - new Date(a.date || 0);
    });
}


// Create a timeline item using safe DOM operations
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


// Show the empty activity state
function showEmptyActivities() {
    const state = document.getElementById("activityState");
    const count = document.getElementById("activityCount");

    state.replaceChildren();
    state.hidden = false;
    count.textContent = "بدون فعالیت";

    const empty = createElement("div", "activity-empty");

    empty.append(
        createElement("strong", "", "هنوز فعالیتی ثبت نکرده‌ای."),
        createElement(
            "p",
            "",
            "اولین سفر یا درخواست هم‌سفری خودت را آغاز کن."
        )
    );

    state.append(empty);
}


// Load personal trips and sent requests
async function loadActivities() {
    const state = document.getElementById("activityState");
    const list = document.getElementById("activityList");
    const count = document.getElementById("activityCount");
    const retryButton = document.getElementById("retryActivity");

    if (!state || !list) {
        return;
    }

    state.hidden = false;
    list.hidden = true;
    retryButton.hidden = true;

    state.textContent = "در حال دریافت فعالیت‌ها...";
    count.textContent = "در حال بارگذاری";

    const results = await Promise.allSettled([
        window.apiRequest("/api/me/trips"),
        window.apiRequest("/api/me/requests")
    ]);

    const tripsResult = results[0];
    const requestsResult = results[1];

    if (
        tripsResult.status === "rejected" &&
        requestsResult.status === "rejected"
    ) {
        state.textContent = "دریافت فعالیت‌ها امکان‌پذیر نیست.";
        count.textContent = "نامشخص";
        retryButton.hidden = false;
        return;
    }

    const trips = tripsResult.status === "fulfilled"
        ? extractCollection(tripsResult.value, "trips")
        : [];

    const requests = requestsResult.status === "fulfilled"
        ? extractCollection(requestsResult.value, "requests")
        : [];

    const activities = buildActivities(trips, requests);

    list.replaceChildren();
    state.hidden = true;

    if (activities.length === 0) {
        showEmptyActivities();
        return;
    }

    activities.forEach((activity) => {
        list.append(createActivityItem(activity));
    });

    count.textContent =
        `${activities.length.toLocaleString("fa-IR")} فعالیت`;

    if (
        tripsResult.status === "rejected" ||
        requestsResult.status === "rejected"
    ) {
        count.textContent += " · اطلاعات ناقص";
    }

    list.hidden = false;
}


// Display a section that has not been implemented yet
function renderRoutePlaceholder(routeName) {
    const route = routeConfig[routeName];

    viewContainer.replaceChildren();

    const panel = createElement("section", "route-placeholder");

    panel.append(
        createElement("span", "", "فضای کاری پایه‌سفر"),
        createElement("h1", "", route.title),
        createElement("p", "", route.description)
    );

    viewContainer.append(panel);
}


// Render the selected application section
function renderRoute() {
    const { name } = getCurrentRoute();
    const route = routeConfig[name] ? name : "overview";

    updateNavigation(route);
    updateBreadcrumb(route);

    if (route === "overview") {
        renderOverview();
    } else {
        renderRoutePlaceholder(route);
    }
}


// Update the account information in the header
function updateHeader(profile) {
    const name = profile?.name?.trim() || "هم‌سفر";

    headerUserName.textContent = name;
    headerAvatar.textContent = Array.from(name)[0] || "ه";
}


// Show authentication or connection feedback
function showAccessState(title, message) {
    appLayout.hidden = true;
    mobileNavigation.hidden = true;
    accessState.hidden = false;

    accessTitle.textContent = title;
    accessMessage.textContent = message;
}


// Verify the session before showing personal information
async function initializeDashboard() {
    appLayout.hidden = true;
    mobileNavigation.hidden = true;
    accessState.hidden = true;
    logoutButton.hidden = true;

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
