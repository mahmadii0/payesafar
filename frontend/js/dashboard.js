
"use strict";

const dashboardContent = document.getElementById("dashboardContent");
const dashboardAccess = document.getElementById("dashboardAccess");
const accessMessage = document.getElementById("accessMessage");
const userName = document.getElementById("userName");

const activityList = document.getElementById("activityList");
const activityState = document.getElementById("activityState");
const activityCount = document.getElementById("activityCount");
const activityError = document.getElementById("activityError");

const retryDashboard = document.getElementById("retryDashboard");
const retryActivity = document.getElementById("retryActivity");
const logoutButton = document.getElementById("logoutButton");
const dashboardYear = document.getElementById("dashboardYear");


// Read arrays from the supported API response shapes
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


// Format timestamps using the local university time zone
function formatDate(value) {
    if (!value) {
        return "";
    }

    let dateValue = value;

    if (typeof value === "number") {
        dateValue = value < 1e12 ? value * 1000 : value;
    }

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return new Intl.DateTimeFormat("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Tehran"
    }).format(date);
}


function getTripDestination(trip) {
    return trip?.destination_city ||
        trip?.destination_text ||
        "مقصد مشخص‌شده";
}


function getTripType(type) {
    const labels = {
        intra_city: "سفر درون‌شهری",
        inter_city: "سفر بین‌شهری"
    };

    return labels[type] || "سفر";
}


function getTripRole(role) {
    const labels = {
        driver: "راننده",
        passenger: "مسافر"
    };

    return labels[role] || "نقش مشخص‌نشده";
}


// Translate API states into user-friendly labels
function getStatusInfo(status, type) {
    const tripStatuses = {
        active: {
            label: "فعال",
            className: "status-active"
        },
        closed: {
            label: "بسته‌شده",
            className: "status-closed"
        }
    };

    const requestStatuses = {
        pending: {
            label: "در انتظار پاسخ",
            className: "status-pending"
        },
        accepted: {
            label: "پذیرفته‌شده",
            className: "status-accepted"
        },
        rejected: {
            label: "ردشده",
            className: "status-rejected"
        }
    };

    const statuses = type === "request"
        ? requestStatuses
        : tripStatuses;

    return statuses[status] || {
        label: "ثبت‌شده",
        className: "status-default"
    };
}


// Prepare the data for a unified activity timeline
function buildActivities(trips, requests) {
    const tripActivities = trips.map((trip) => {
        const destination = getTripDestination(trip);

        return {
            type: "trip",
            title: `ثبت سفر به ${destination}`,
            description: `${getTripType(trip.type)} · ${getTripRole(trip.role)}`,
            date: trip.created_at || trip.departure_at,
            detailDate: trip.departure_at,
            status: trip.status,
            sortDate: trip.created_at || trip.departure_at
        };
    });

    const requestActivities = requests.map((request) => {
        const trip = request.trip || request.Trip || request;
        const destination = getTripDestination(trip);

        return {
            type: "request",
            title: "درخواست هم‌سفری",
            description: `برای سفر به ${destination}`,
            date: request.created_at,
            detailDate: null,
            status: request.status,
            sortDate: request.created_at
        };
    });

    return [...tripActivities, ...requestActivities].sort((a, b) => {
        const firstDate = new Date(a.sortDate || 0).getTime();
        const secondDate = new Date(b.sortDate || 0).getTime();

        return secondDate - firstDate;
    });
}


// Create activity rows without inserting HTML strings
function createActivityItem(activity) {
    const item = document.createElement("li");
    item.className = "activity-item";

    const markerWrap = document.createElement("span");
    markerWrap.className = "activity-marker-wrap";

    const marker = document.createElement("span");
    marker.className = "activity-marker";

    if (activity.type === "request") {
        marker.classList.add("is-request");
    }

    markerWrap.append(marker);

    const details = document.createElement("div");
    details.className = "activity-details";

    const title = document.createElement("strong");
    title.textContent = activity.title;

    const description = document.createElement("p");
    description.textContent = activity.description;

    if (activity.detailDate) {
        const departureDate = formatDate(activity.detailDate);

        if (departureDate) {
            description.textContent += ` · حرکت: ${departureDate}`;
        }
    }

    details.append(title, description);

    const meta = document.createElement("div");
    meta.className = "activity-meta";

    const date = document.createElement("span");
    date.className = "activity-date";

    const formattedDate = formatDate(activity.date);
    date.textContent = formattedDate
        ? `ثبت: ${formattedDate}`
        : "زمان ثبت نامشخص";

    const statusInfo = getStatusInfo(activity.status, activity.type);

    const status = document.createElement("span");
    status.className = `activity-status ${statusInfo.className}`;
    status.textContent = statusInfo.label;

    meta.append(date, status);
    item.append(markerWrap, details, meta);

    return item;
}


// Show activity loading, empty, or error messages
function showActivityState(message, type = "normal") {
    activityState.replaceChildren();
    activityState.hidden = false;
    activityList.hidden = true;

    if (type === "loading") {
        const loader = document.createElement("span");
        loader.className = "activity-loader";
        loader.setAttribute("aria-hidden", "true");

        activityState.append(loader);
    }

    const text = document.createElement("span");
    text.textContent = message;

    activityState.append(text);
}


// Display the activity timeline
function renderActivities(activities) {
    activityList.replaceChildren();
    activityState.replaceChildren();
    activityState.hidden = true;

    if (activities.length === 0) {
        activityList.hidden = true;
        activityCount.textContent = "بدون فعالیت";

        const emptyState = document.createElement("div");
        emptyState.className = "activity-empty";

        const icon = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "svg"
        );

        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("fill", "none");
        icon.setAttribute("aria-hidden", "true");

        const path = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "path"
        );

        path.setAttribute(
            "d",
            "M3 12H21M3 12L8 7M3 12L8 17M21 12L16 7M21 12L16 17"
        );
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "1.5");
        path.setAttribute("stroke-linecap", "round");

        icon.append(path);

        const title = document.createElement("strong");
        title.textContent = "هنوز فعالیتی ثبت نکرده‌ای.";

        const description = document.createElement("p");
        description.textContent =
            "اولین سفر یا درخواست هم‌سفری خودت را آغاز کن.";

        emptyState.append(icon, title, description);
        activityState.append(emptyState);
        activityState.hidden = false;

        return;
    }

    activities.forEach((activity) => {
        activityList.append(createActivityItem(activity));
    });

    activityCount.textContent = `${activities.length.toLocaleString("fa-IR")} فعالیت`;
    activityList.hidden = false;
}


// Load the user's trips and requests
async function loadActivities() {
    activityError.hidden = true;
    showActivityState("در حال دریافت فعالیت‌ها...", "loading");
    activityCount.textContent = "در حال بارگذاری";

    const results = await Promise.allSettled([
        window.apiRequest("/api/me/trips"),
        window.apiRequest("/api/me/requests")
    ]);

    const tripsResult = results[0];
    const requestsResult = results[1];

    const trips = tripsResult.status === "fulfilled"
        ? extractCollection(tripsResult.value, "trips")
        : [];

    const requests = requestsResult.status === "fulfilled"
        ? extractCollection(requestsResult.value, "requests")
        : [];

    if (
        tripsResult.status === "rejected" &&
        requestsResult.status === "rejected"
    ) {
        showActivityState(
            "دریافت فعالیت‌ها با مشکل مواجه شد. دوباره تلاش کن."
        );

        activityCount.textContent = "نامشخص";
        activityError.hidden = false;
        return;
    }

    const activities = buildActivities(trips, requests);

    renderActivities(activities);

    activityError.hidden =
        tripsResult.status === "fulfilled" &&
        requestsResult.status === "fulfilled";
}


// Load the authenticated user's profile
async function loadDashboard() {
    dashboardContent.hidden = true;
    dashboardAccess.hidden = true;

    try {
        const profile = await window.apiRequest("/api/me");
        const account = profile.user || profile;

        const name = account.name?.trim() || "هم‌سفر";
        userName.textContent = name;

        dashboardContent.hidden = false;
        dashboardYear.textContent = new Date().getFullYear();

        if (logoutButton) {
            logoutButton.hidden = false;
        }

        await loadActivities();

    } catch (error) {
        dashboardAccess.hidden = false;

        accessMessage.textContent =
            "برای مشاهده فضای شخصی باید وارد حساب شده باشی و سامانه در دسترس باشد.";

        if (logoutButton) {
            logoutButton.hidden = true;
        }
    }
}


// Retry dashboard loading
retryDashboard.addEventListener("click", loadDashboard);
retryActivity.addEventListener("click", loadActivities);


// End the current session
logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "در حال خروج...";

    try {
        await window.apiRequest("/api/auth/logout", {
            method: "POST"
        });

        window.location.href = "login.html";

    } catch {
        logoutButton.disabled = false;
        logoutButton.textContent = "خروج";
        showActivityState("خروج از حساب انجام نشد. دوباره تلاش کن.");
    }
});


// Set the footer year and load the dashboard
dashboardYear.textContent = new Date().getFullYear();
loadDashboard();
