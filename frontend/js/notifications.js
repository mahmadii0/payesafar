
"use strict";

window.notificationCenter = (() => {
    const POLLING_INTERVAL = 30000;
    const MAX_NOTIFICATIONS = 20;

    const state = {
        notifications: [],
        loading: false,
        loaded: false,
        preview: false,
        pollTimer: null
    };

    let menu;
    let toggle;
    let badge;
    let panel;
    let list;
    let summary;
    let feedback;
    let refreshButton;

    function createElement(tagName, className = "", text = "") {
        const element = document.createElement(tagName);

        if (className) {
            element.className = className;
        }

        if (text !== "") {
            element.textContent = String(text);
        }

        return element;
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


    function getNotificationType(notification) {
        return String(notification?.type || "").toLowerCase();
    }


    function getNotificationId(notification) {
        return String(notification?.id ?? notification?.ID ?? "");
    }


    function getActorName(notification) {
        return notification?.actor?.name ||
            notification?.actor_name ||
            notification?.Actor?.Name ||
            "ثبت‌کننده سفر";
    }


    function getTrip(notification) {
        return notification?.trip ||
            notification?.metadata?.trip ||
            {};
    }


    function getTripId(notification) {
        const trip = getTrip(notification);

        return notification?.trip_id ||
            trip?.id ||
            notification?.metadata?.trip_id ||
            null;
    }


    function getRequestId(notification) {
        return notification?.request_id ||
            notification?.request?.id ||
            notification?.metadata?.request_id ||
            null;
    }


    function getDestination(trip) {
        return trip?.destination_city ||
            trip?.destination_text ||
            "مقصد مشخص‌نشده";
    }


    function formatDate(value) {
        if (!value) {
            return "زمان حرکت مشخص نشده";
        }

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "زمان حرکت مشخص نشده";
        }

        return new Intl.DateTimeFormat("fa-IR", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Asia/Tehran"
        }).format(date);
    }


    function isRead(notification) {
        if (typeof notification?.is_read === "boolean") {
            return notification.is_read;
        }

        if (notification?.read_at !== undefined) {
            return Boolean(notification.read_at);
        }

        return notification?.status === "read";
    }


    // Build titles for known notification events
    function getTitle(notification) {
        const type = getNotificationType(notification);
        const actorName = getActorName(notification);
        const replacementName =
            notification?.metadata?.replacement_requester?.name ||
            "متقاضی بعدی";

        switch (type) {
            case "request.accepted":
                return `تأیید شما توسط ${actorName}`;

            case "request.auto_accepted":
                return "درخواست شما به‌صورت خودکار پذیرفته شد";

            case "lobby.queue_advanced":
                return "جایگاه آزادشده جایگزین شد";

            case "lobby.seat_released":
                return "یک جایگاه در لابی آزاد شد";

            case "request.cancelled":
                return `انصراف ${actorName} از هم‌سفری`;

            default:
                return notification?.title || "اعلان جدید پایه‌سفر";
        }
    }


    function getMessage(notification) {
        if (notification?.message) {
            return notification.message;
        }

        const type = getNotificationType(notification);
        const actorName = getActorName(notification);
        const replacementName =
            notification?.metadata?.replacement_requester?.name ||
            "متقاضی بعدی";

        switch (type) {
            case "request.accepted":
                return `درخواست هم‌سفری تو توسط ${actorName} پذیرفته شد. مشخصات سفر را بررسی کن و برای هماهنگی اقدام کن.`;

            case "request.auto_accepted":
                return "با آزاد شدن یک جایگاه، درخواست تو از صف انتظار به‌صورت خودکار پذیرفته شد.";

            case "lobby.queue_advanced":
                return `${actorName} از سفر انصراف داد و درخواست ${replacementName} به‌صورت خودکار جایگزین شد.`;

            case "lobby.seat_released":
                return `${actorName} از سفر انصراف داد. یک جایگاه در لابی آزاد شده است.`;

            case "request.cancelled":
                return `${actorName} درخواست هم‌سفری خود را لغو کرده است.`;

            default:
                return "برای مشاهده جزئیات، این اعلان را باز کن.";
        }
    }


    function getActionRoute(notification) {
        const type = getNotificationType(notification);
        const requestId = getRequestId(notification);
        const tripId = getTripId(notification);

        if (
            (
                type === "request.accepted" ||
                type === "request.auto_accepted"
            ) &&
            requestId
        ) {
            return `#/connection/${encodeURIComponent(requestId)}`;
        }

        if (
            (
                type === "lobby.queue_advanced" ||
                type === "lobby.seat_released" ||
                type === "request.cancelled"
            ) &&
            tripId
        ) {
            return `#/lobby/${encodeURIComponent(tripId)}`;
        }

        if (tripId) {
            return "#/discover";
        }

        return "";
    }


    function getTripSummary(notification) {
        const trip = getTrip(notification);

        if (!trip?.id && !trip?.destination_city && !trip?.destination_text) {
            return null;
        }

        return {
            type: trip.type === "inter_city"
                ? "بین‌شهری"
                : "درون‌شهری",

            destination: getDestination(trip),

            departure: formatDate(trip.departure_at)
        };
    }


    function showFeedback(message, type = "error") {
        feedback.hidden = false;
        feedback.className = `notification-feedback is-${type}`;
        feedback.textContent = message;
    }


    function clearFeedback() {
        feedback.hidden = true;
        feedback.textContent = "";
    }


    function updateBadge() {
        const unreadCount = state.notifications.filter(
            (notification) => !isRead(notification)
        ).length;

        badge.hidden = unreadCount === 0;

        badge.textContent = unreadCount > 9
            ? "۹+"
            : unreadCount.toLocaleString("fa-IR");

        badge.setAttribute(
            "aria-label",
            `${unreadCount.toLocaleString("fa-IR")} اعلان خوانده‌نشده`
        );

        summary.textContent = unreadCount
            ? `${unreadCount.toLocaleString("fa-IR")} اعلان خوانده‌نشده`
            : "همه اعلان‌ها خوانده شده‌اند";
    }


    function createNotificationCard(notification) {
        const id = getNotificationId(notification);
        const unread = !isRead(notification);

        const card = createElement(
            "button",
            `notification-card${unread ? " is-unread" : ""}`
        );

        card.type = "button";
        card.dataset.notificationId = id;

        const indicator = createElement(
            "span",
            "notification-indicator"
        );

        indicator.setAttribute("aria-hidden", "true");

        const content = createElement(
            "span",
            "notification-content"
        );

        const heading = createElement(
            "span",
            "notification-card-heading"
        );

        heading.append(
            createElement(
                "strong",
                "notification-title",
                getTitle(notification)
            )
        );

        if (unread) {
            heading.append(
                createElement(
                    "span",
                    "notification-unread-label",
                    "جدید"
                )
            );
        }

        const message = createElement(
            "span",
            "notification-message",
            getMessage(notification)
        );

        content.append(heading, message);

        const tripSummary = getTripSummary(notification);

        if (tripSummary) {
            const trip = createElement(
                "span",
                "notification-trip-summary"
            );

            trip.append(
                createElement(
                    "strong",
                    "",
                    `${tripSummary.type} · ${tripSummary.destination}`
                ),
                createElement(
                    "small",
                    "",
                    `زمان حرکت: ${tripSummary.departure}`
                )
            );

            content.append(trip);
        }

        const createdAt = notification?.created_at
            ? formatDate(notification.created_at)
            : "";

        const footer = createElement(
            "span",
            "notification-card-footer"
        );

        footer.append(
            createElement(
                "span",
                "",
                createdAt
            )
        );

        if (getActionRoute(notification)) {
            footer.append(
                createElement(
                    "span",
                    "notification-action-label",
                    "مشاهده جزئیات ←"
                )
            );
        }

        content.append(footer);

        card.append(indicator, content);

        card.addEventListener("click", () => {
            handleNotificationClick(notification);
        });

        return card;
    }


    function renderNotifications() {
        list.replaceChildren();

        updateBadge();

        if (!state.notifications.length) {
            const empty = createElement(
                "div",
                "notification-empty"
            );

            empty.append(
                createElement(
                    "strong",
                    "",
                    "هنوز اعلانی دریافت نکرده‌ای."
                ),
                createElement(
                    "p",
                    "",
                    "پذیرش درخواست‌ها و تغییرات سفرها در این قسمت نمایش داده می‌شوند."
                )
            );

            list.append(empty);
            return;
        }

        state.notifications.forEach((notification) => {
            list.append(
                createNotificationCard(notification)
            );
        });
    }


    async function markAsRead(notification) {
        if (isRead(notification)) {
            return;
        }

        const notificationId = getNotificationId(notification);

        if (!notificationId) {
            return;
        }

        if (!state.preview) {
            await window.apiRequest(
                `/api/notifications/${encodeURIComponent(notificationId)}/read`,
                {
                    method: "PATCH",
                    body: {}
                }
            );
        }

        notification.is_read = true;
        notification.read_at = new Date().toISOString();
    }


    async function handleNotificationClick(notification) {
        const route = getActionRoute(notification);

        clearFeedback();

        try {
            await markAsRead(notification);

            renderNotifications();

        } catch (error) {
            showFeedback(
                error.message || "وضعیت خوانده‌شدن اعلان ذخیره نشد.",
                "error"
            );
        }

        panel.hidden = true;
        toggle.setAttribute("aria-expanded", "false");

        if (route) {
            location.hash = route;
        }
    }


    function getPreviewNotifications() {
        const now = Date.now();

        return [
            {
                id: "preview-notification-01",
                type: "request.accepted",
                title: "تأیید شما توسط محمود رضایی",
                message: "درخواست هم‌سفری تو برای این مسیر توسط محمود رضایی پذیرفته شد. برای هماهنگی، جزئیات سفر را بررسی کن.",
                is_read: false,
                created_at: new Date(now - 5 * 60000).toISOString(),
                actor: {
                    id: "preview-owner-01",
                    name: "محمود رضایی"
                },
                request_id: "preview-request-accepted",
                trip: {
                    id: "preview-trip-accepted",
                    type: "inter_city",
                    role: "driver",
                    destination_city: "اصفهان",
                    departure_at: new Date(
                        now + 2 * 24 * 60 * 60 * 1000
                    ).toISOString()
                }
            },
            {
                id: "preview-notification-02",
                type: "request.auto_accepted",
                title: "درخواست شما به‌صورت خودکار پذیرفته شد",
                message: "با آزاد شدن یک جایگاه، درخواست تو از صف انتظار به‌صورت خودکار پذیرفته شد.",
                is_read: false,
                created_at: new Date(now - 25 * 60000).toISOString(),
                actor: {
                    id: "system",
                    name: "سامانه"
                },
                request_id: "preview-request-auto",
                trip: {
                    id: "preview-trip-auto",
                    type: "inter_city",
                    role: "driver",
                    destination_city: "شیراز",
                    departure_at: new Date(
                        now + 3 * 24 * 60 * 60 * 1000
                    ).toISOString()
                }
            },
            {
                id: "preview-notification-03",
                type: "lobby.queue_advanced",
                title: "جایگاه آزادشده جایگزین شد",
                message: "علی رضایی از سفر انصراف داد و درخواست سارا احمدی به‌صورت خودکار پذیرفته شد.",
                is_read: true,
                created_at: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
                actor: {
                    id: "preview-student-01",
                    name: "علی رضایی"
                },
                trip: {
                    id: "preview-trip-owner",
                    type: "inter_city",
                    role: "driver",
                    destination_city: "تبریز",
                    departure_at: new Date(
                        now + 5 * 24 * 60 * 60 * 1000
                    ).toISOString()
                },
                metadata: {
                    replacement_requester: {
                        id: "preview-student-02",
                        name: "سارا احمدی"
                    }
                }
            }
        ];
    }


    async function loadNotifications(options = {}) {
        const { quiet = false } = options;

        if (state.loading) {
            return;
        }

        if (!quiet) {
            clearFeedback();

            if (!state.loaded) {
                list.replaceChildren(
                    createElement(
                        "div",
                        "notification-loading",
                        "در حال دریافت اعلان‌ها..."
                    )
                );
            }
        }

        state.loading = true;
        refreshButton.disabled = true;

        try {
            let notifications;

            if (state.preview) {
                notifications = getPreviewNotifications();

            } else {
                const result = await window.apiRequest(
                    `/api/me/notifications?limit=${MAX_NOTIFICATIONS}`
                );

                notifications = extractCollection(
                    result,
                    "notifications"
                );
            }

            state.notifications = notifications
                .sort((first, second) => {
                    return new Date(second.created_at || 0) -
                        new Date(first.created_at || 0);
                })
                .slice(0, MAX_NOTIFICATIONS);

            state.loaded = true;

            renderNotifications();

        } catch (error) {
            if (!state.loaded) {
                list.replaceChildren(
                    createElement(
                        "div",
                        "notification-error",
                        error.message || "دریافت اعلان‌ها امکان‌پذیر نیست."
                    )
                );
            } else if (!quiet) {
                showFeedback(
                    error.message || "به‌روزرسانی اعلان‌ها انجام نشد."
                );
            }

        } finally {
            state.loading = false;
            refreshButton.disabled = false;
        }
    }


    function openPanel() {
        panel.hidden = false;
        toggle.setAttribute("aria-expanded", "true");

        loadNotifications({ quiet: true });
    }


    function closePanel() {
        panel.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
    }


    function togglePanel() {
        if (panel.hidden) {
            openPanel();
        } else {
            closePanel();
        }
    }


    function startPolling() {
        if (state.preview || state.pollTimer) {
            return;
        }

        state.pollTimer = window.setInterval(() => {
            if (document.visibilityState === "visible") {
                loadNotifications({ quiet: true });
            }
        }, POLLING_INTERVAL);

        document.addEventListener(
            "visibilitychange",
            handleVisibilityChange
        );
    }


    function handleVisibilityChange() {
        if (document.visibilityState === "visible") {
            loadNotifications({ quiet: true });
        }
    }


    function initializeElements() {
        menu = document.getElementById("notificationMenu");
        toggle = document.getElementById("notificationToggle");
        badge = document.getElementById("notificationBadge");
        panel = document.getElementById("notificationPanel");
        list = document.getElementById("notificationList");
        summary = document.getElementById("notificationUnreadSummary");
        feedback = document.getElementById("notificationFeedback");
        refreshButton = document.getElementById("notificationRefresh");

        if (
            !menu ||
            !toggle ||
            !badge ||
            !panel ||
            !list ||
            !summary ||
            !feedback ||
            !refreshButton
        ) {
            return false;
        }

        toggle.addEventListener("click", togglePanel);

        refreshButton.addEventListener("click", () => {
            loadNotifications();
        });

        document.addEventListener("pointerdown", (event) => {
            if (!menu.contains(event.target)) {
                closePanel();
            }
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && !panel.hidden) {
                closePanel();
                toggle.focus();
            }
        });

        return true;
    }


    function startWhenAuthenticated() {
        const appLayout = document.getElementById("appLayout");

        if (!appLayout) {
            return;
        }

        const start = () => {
            if (state.started || appLayout.hidden) {
                return;
            }

            state.started = true;
            menu.hidden = false;

            state.preview =
                ["localhost", "127.0.0.1"].includes(location.hostname) &&
                new URLSearchParams(location.search).get("preview") === "1";

            loadNotifications();
            startPolling();
        };

        if (!appLayout.hidden) {
            start();
            return;
        }

        const observer = new MutationObserver(() => {
            if (!appLayout.hidden) {
                observer.disconnect();
                start();
            }
        });

        observer.observe(appLayout, {
            attributes: true,
            attributeFilter: ["hidden"]
        });
    }


    function initialize() {
        if (!initializeElements()) {
            return;
        }

        startWhenAuthenticated();
    }


    initialize();

    return {
        refresh: loadNotifications,
        close: closePanel
    };

})();
