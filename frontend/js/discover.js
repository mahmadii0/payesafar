
"use strict";

window.discoverView = (() => {
    const DAY_IN_MS = 24 * 60 * 60 * 1000;
    const POLLING_INTERVAL = 20000;

    const TYPE_LABELS = {
        intra_city: "درون‌شهری",
        inter_city: "بین‌شهری"
    };

    const ROLE_LABELS = {
        driver: "راننده",
        passenger: "مسافر"
    };

    const TRIP_STATUSES = {
        active: ["فعال", "status-active"],
        closed: ["بسته‌شده", "status-closed"]
    };

    const REQUEST_STATUSES = {
        pending: ["در انتظار تأیید", "status-pending"],
        accepted: ["پذیرفته‌شده", "status-accepted"],
        rejected: ["رد شده", "status-rejected"]
    };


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


    function createIcon(type, className = "") {
        const namespace = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(namespace, "svg");

        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "1.7");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");

        if (className) {
            svg.setAttribute("class", className);
        }

        const shapes = {
            university: [
                ["path", {
                    d: "M3 9L12 4L21 9M5 10V18M9 10V18M15 10V18M19 10V18M3 20H21"
                }],
                ["path", { d: "M2 9H22" }]
            ],
            location: [
                ["path", {
                    d: "M20 10C20 15 12 22 12 22C12 22 4 15 4 10C4 5.6 7.6 2 12 2C16.4 2 20 5.6 20 10Z"
                }],
                ["circle", { cx: "12", cy: "10", r: "2.5" }]
            ],
            calendar: [
                ["rect", {
                    x: "3",
                    y: "5",
                    width: "18",
                    height: "16",
                    rx: "2"
                }],
                ["path", { d: "M16 3V7M8 3V7M3 10H21" }]
            ],
            users: [
                ["circle", { cx: "9", cy: "8", r: "3" }],
                ["path", {
                    d: "M3 20C3 16.7 5.4 14 9 14C12.6 14 15 16.7 15 20"
                }],
                ["path", {
                    d: "M16 5.5C18 5.8 19.5 7.3 19.5 9.2C19.5 10.7 18.6 12 17.3 12.7"
                }],
                ["path", { d: "M17 15C19.4 15.7 21 17.5 21 20" }]
            ],
            user: [
                ["circle", { cx: "12", cy: "8", r: "4" }],
                ["path", {
                    d: "M4 21C4 16.8 7.6 14 12 14C16.4 14 20 16.8 20 21"
                }]
            ],
            close: [
                ["path", { d: "M18 6L6 18M6 6L18 18" }]
            ],
            arrow: [
                ["path", { d: "M16 10H4M4 10L9 5M4 10L9 15" }]
            ]
        };

        (shapes[type] || []).forEach(([tagName, attributes]) => {
            const shape = document.createElementNS(namespace, tagName);

            Object.entries(attributes).forEach(([key, value]) => {
                shape.setAttribute(key, value);
            });

            svg.append(shape);
        });

        return svg;
    }


    function normalizeText(value) {
        return String(value || "")
            .trim()
            .toLowerCase()
            .replace(/[يى]/g, "ی")
            .replace(/ك/g, "ک")
            .replace(/[\u064B-\u065F\u0670]/g, "")
            .replace(/\s+/g, " ");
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


    function getTripId(trip) {
        return trip?.id ?? trip?.ID ?? null;
    }


    function getRequestId(request) {
        return request?.id ?? request?.ID ?? null;
    }


    function getRequestTripId(request) {
        return String(
            request?.trip_id ??
            request?.trip?.id ??
            request?.Trip?.ID ??
            ""
        );
    }


    function getOwnerId(trip) {
        return String(
            trip?.owner_id ??
            trip?.owner?.id ??
            trip?.Owner?.ID ??
            ""
        );
    }


    function getOwnerName(trip) {
        return trip?.owner?.name ||
            trip?.owner_name ||
            trip?.Owner?.Name ||
            "دانشجوی ثبت‌کننده";
    }


    function getDestination(trip) {
        return trip?.destination_city ||
            trip?.destination_text ||
            "مقصد مشخص‌نشده";
    }


    function getTypeLabel(type) {
        return TYPE_LABELS[type] || "نوع سفر مشخص نشده";
    }


    function getRoleLabel(role) {
        return ROLE_LABELS[role] || "نقش مشخص نشده";
    }


    function formatDate(value, includeTime = true) {
        if (!value) {
            return "زمان مشخص نشده";
        }

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "زمان مشخص نشده";
        }

        return new Intl.DateTimeFormat("fa-IR", {
            dateStyle: "medium",
            ...(includeTime ? { timeStyle: "short" } : {}),
            timeZone: "Asia/Tehran"
        }).format(date);
    }


    function getDepartureTime(trip) {
        if (!trip?.departure_at) {
            return NaN;
        }

        return new Date(trip.departure_at).getTime();
    }


    function getTimeCategory(trip) {
        const departure = getDepartureTime(trip);

        if (Number.isNaN(departure)) {
            return "scheduled";
        }

        const remaining = departure - Date.now();

        if (remaining < 0) {
            return "past";
        }

        return remaining <= DAY_IN_MS
            ? "soon"
            : "scheduled";
    }


    function formatCapacity(value) {
        const count = Number(value);

        if (!Number.isInteger(count) || count < 0) {
            return "ظرفیت مشخص نشده";
        }

        return `ظرفیت کل: ${count.toLocaleString("fa-IR")} نفر`;
    }


    function getRequestState(trip, state) {
        const ownerId = getOwnerId(trip);
        const currentUserId = String(
            state.context.currentUser?.id ?? ""
        );

        if (
            ownerId &&
            currentUserId &&
            ownerId === currentUserId
        ) {
            return { type: "owner" };
        }

        if (!state.requestsAvailable) {
            return { type: "unknown" };
        }

        const request = state.requestsMap.get(
            String(getTripId(trip))
        );

        if (!request) {
            return { type: "none" };
        }

        const status = String(request.status || "").toLowerCase();

        if (status === "cancelled" || status === "canceled") {
            return { type: "none" };
        }

        return {
            type: status || "unknown",
            id: getRequestId(request),
            request
        };
    }


    function getStatusInfo(status, type) {
        const statuses = type === "request"
            ? REQUEST_STATUSES
            : TRIP_STATUSES;

        const result = statuses[status];

        return result
            ? {
                label: result[0],
                className: result[1]
            }
            : {
                label: "وضعیت نامشخص",
                className: "status-default"
            };
    }


    // Local data is used only for interface review
    function getPreviewData(context) {
        const now = Date.now();

        const trips = [
            {
                id: "preview-trip-01",
                owner_id: "other-user-01",
                type: "inter_city",
                role: "driver",
                destination_city: "اصفهان",
                departure_at: new Date(
                    now + 4 * 60 * 60 * 1000
                ).toISOString(),
                max_companions: 3,
                status: "active",
                notes: "حرکت از دانشگاه، با توقف کوتاه در مسیر.",
                owner: {
                    id: "other-user-01",
                    name: "دانشجوی میزبان"
                }
            },
            {
                id: "preview-trip-02",
                owner_id: "other-user-02",
                type: "intra_city",
                role: "passenger",
                destination_text: "ایستگاه راه‌آهن",
                departure_at: new Date(
                    now + 9 * 60 * 60 * 1000
                ).toISOString(),
                max_companions: 2,
                status: "active",
                notes: "در جست‌وجوی هم‌سفر برای تقسیم هزینه رفت‌وآمد.",
                owner: {
                    id: "other-user-02",
                    name: "دانشجوی همراه"
                }
            },
            {
                id: "preview-trip-03",
                owner_id: "other-user-03",
                type: "inter_city",
                role: "passenger",
                destination_city: "شیراز",
                departure_at: new Date(
                    now + 4 * DAY_IN_MS
                ).toISOString(),
                max_companions: 2,
                status: "active",
                notes: "سفر زمان‌بندی‌شده برای پایان هفته.",
                owner: {
                    id: "other-user-03",
                    name: "دانشجوی دیگر"
                }
            }
        ];

        const requests = [
            {
                id: "preview-request-01",
                trip_id: "preview-trip-01",
                requester_id: context.currentUser?.id,
                status: "pending",
                created_at: new Date(
                    now - 3600000
                ).toISOString()
            },
            {
                id: "preview-request-03",
                trip_id: "preview-trip-03",
                requester_id: context.currentUser?.id,
                status: "accepted",
                created_at: new Date(
                    now - 2 * DAY_IN_MS
                ).toISOString()
            }
        ];

        return { trips, requests };
    }


    function buildFilterForm() {
        const form = createElement("form", "discover-filters");
        form.id = "discoverFilters";

        const createField = (labelText, control) => {
            const label = createElement("label", "filter-field");

            label.append(
                createElement("span", "filter-label", labelText),
                control
            );

            return label;
        };

        const createSelect = (id, name, options) => {
            const select = createElement("select", "filter-control");

            select.id = id;
            select.name = name;

            options.forEach(({ value, label }) => {
                const option = createElement("option", "", label);

                option.value = value;
                select.append(option);
            });

            return select;
        };

        const typeSelect = createSelect("filterType", "type", [
            { value: "all", label: "همه سفرها" },
            { value: "intra_city", label: "درون‌شهری" },
            { value: "inter_city", label: "بین‌شهری" }
        ]);

        const roleSelect = createSelect("filterRole", "role", [
            { value: "all", label: "همه نقش‌ها" },
            { value: "driver", label: "راننده" },
            { value: "passenger", label: "مسافر" }
        ]);

        const destinationInput = createElement(
            "input",
            "filter-control"
        );

        destinationInput.type = "search";
        destinationInput.name = "destination";
        destinationInput.id = "filterDestination";
        destinationInput.placeholder = "نام شهر یا مقصد";
        destinationInput.autocomplete = "off";

        const fromInput = createElement(
            "input",
            "filter-control"
        );

        fromInput.type = "date";
        fromInput.name = "from";
        fromInput.id = "filterFrom";

        const toInput = createElement(
            "input",
            "filter-control"
        );

        toInput.type = "date";
        toInput.name = "to";
        toInput.id = "filterTo";

        form.append(
            createField("نوع سفر", typeSelect),
            createField("نقش موردنظر", roleSelect),
            createField("مقصد", destinationInput),
            createField("از تاریخ", fromInput),
            createField("تا تاریخ", toInput)
        );

        const actions = createElement("div", "filter-actions");

        const submit = createElement(
            "button",
            "button button-primary",
            "اعمال فیلتر"
        );

        submit.type = "submit";

        const reset = createElement(
            "button",
            "filter-reset",
            "پاک کردن"
        );

        reset.type = "reset";

        actions.append(submit, reset);
        form.append(actions);

        return form;
    }


    function createScopeTabs() {
        const wrapper = createElement("div", "discover-scopes");

        wrapper.setAttribute("role", "group");
        wrapper.setAttribute(
            "aria-label",
            "دسته‌بندی زمانی سفرها"
        );

        const tabs = [
            ["all", "همه سفرها"],
            ["soon", "حرکت نزدیک"],
            ["scheduled", "زمان‌بندی‌شده"]
        ];

        tabs.forEach(([value, label]) => {
            const button = createElement(
                "button",
                `scope-tab${value === "all" ? " is-active" : ""}`,
                label
            );

            button.type = "button";
            button.dataset.scope = value;

            button.setAttribute(
                "aria-pressed",
                String(value === "all")
            );

            wrapper.append(button);
        });

        return wrapper;
    }


    function getFilteredTrips(state) {
        const filters = state.filters;
        const destinationQuery = normalizeText(filters.destination);

        const fromDate = filters.from
            ? new Date(`${filters.from}T00:00:00`).getTime()
            : -Infinity;

        const toDate = filters.to
            ? new Date(`${filters.to}T23:59:59.999`).getTime()
            : Infinity;

        return state.trips
            .filter((trip) => {
                const tripId = getTripId(trip);

                if (tripId === null || tripId === undefined) {
                    return false;
                }

                if (trip.status && trip.status !== "active") {
                    return false;
                }

                if (
                    filters.type !== "all" &&
                    trip.type !== filters.type
                ) {
                    return false;
                }

                if (
                    filters.role !== "all" &&
                    trip.role !== filters.role
                ) {
                    return false;
                }

                if (
                    state.activeScope !== "all" &&
                    getTimeCategory(trip) !== state.activeScope
                ) {
                    return false;
                }

                if (destinationQuery) {
                    const searchableText = normalizeText(
                        `${getDestination(trip)} ${trip.notes || ""}`
                    );

                    if (!searchableText.includes(destinationQuery)) {
                        return false;
                    }
                }

                const departure = getDepartureTime(trip);

                if (!Number.isNaN(departure)) {
                    if (departure < fromDate || departure > toDate) {
                        return false;
                    }
                } else if (filters.from || filters.to) {
                    return false;
                }

                return true;
            })
            .sort((first, second) => {
                const firstTime = getDepartureTime(first);
                const secondTime = getDepartureTime(second);

                return (
                    (Number.isNaN(firstTime) ? Infinity : firstTime) -
                    (Number.isNaN(secondTime) ? Infinity : secondTime)
                );
            });
    }


    function showNotice(state, message, type = "info") {
        state.notice.hidden = false;
        state.notice.className = `discover-notice is-${type}`;
        state.notice.textContent = message;
    }


    function clearNotice(state) {
        state.notice.hidden = true;
        state.notice.textContent = "";
    }


    function renderLoading(state) {
        state.tripList.replaceChildren();

        const loading = createElement("div", "discover-loading");
        const spinner = createElement("span", "discover-spinner");

        spinner.setAttribute("aria-hidden", "true");

        loading.append(
            spinner,
            createElement(
                "span",
                "",
                "در حال بررسی مسیرهای فعال..."
            )
        );

        state.tripList.append(loading);
        state.resultCount.textContent = "در حال بارگذاری";
    }


    function renderError(state, message) {
        state.tripList.replaceChildren();

        const error = createElement("div", "discover-empty");

        error.append(
            createElement(
                "h3",
                "",
                "دریافت سفرها با مشکل مواجه شد."
            ),
            createElement(
                "p",
                "",
                message || "لطفاً اتصال خود را بررسی و دوباره تلاش کن."
            )
        );

        const retry = createElement(
            "button",
            "button button-outline",
            "تلاش دوباره"
        );

        retry.type = "button";
        retry.addEventListener("click", () => loadTrips(state));

        error.append(retry);
        state.tripList.append(error);

        state.resultCount.textContent = "خطا در دریافت";
    }


    function createRequestAction(trip, state) {
        const requestState = getRequestState(trip, state);

        if (
            requestState.type === "accepted" &&
            requestState.id
        ) {
            const link = createElement(
                "a",
                "trip-request-button is-accepted",
                "مشاهده هماهنگی"
            );

            link.href =
                `#/connection/${encodeURIComponent(requestState.id)}`;

            return link;
        }

        if (requestState.type === "pending") {
            const wrapper = createElement(
                "div",
                "trip-request-actions"
            );

            const badge = createElement(
                "span",
                "trip-request-state status-pending",
                "در انتظار تأیید"
            );

            const cancelButton = createElement(
                "button",
                "trip-cancel-button",
                "لغو درخواست"
            );

            cancelButton.type = "button";

            cancelButton.addEventListener("click", () => {
                cancelJoinRequest(
                    trip,
                    requestState.request,
                    cancelButton,
                    state
                );
            });

            wrapper.append(badge, cancelButton);

            return wrapper;
        }

        if (requestState.type === "accepted") {
            return createElement(
                "span",
                "trip-request-state status-accepted",
                "پذیرفته‌شده"
            );
        }

        if (requestState.type === "rejected") {
            return createElement(
                "span",
                "trip-request-state status-rejected",
                "درخواست رد شد"
            );
        }

        if (requestState.type === "owner") {
            return createElement(
                "span",
                "trip-request-state status-default",
                "سفر خودت"
            );
        }

        if (requestState.type === "unknown") {
            return createElement(
                "span",
                "trip-request-state status-default",
                "وضعیت نامشخص"
            );
        }

        const button = createElement(
            "button",
            "trip-request-button",
            "درخواست هم‌سفر شدن"
        );

        button.type = "button";

        if (getTimeCategory(trip) === "past") {
            button.disabled = true;
            button.textContent = "زمان حرکت گذشته";
            return button;
        }

        button.addEventListener("click", () => {
            sendJoinRequest(trip, button, state);
        });

        return button;
    }


    function createTripRow(trip, index, state) {
        const row = createElement("article", "trip-row");

        row.dataset.tripId = String(getTripId(trip));

        const number = createElement(
            "span",
            "trip-row-number",
            String(index + 1).padStart(2, "0")
        );

        const main = createElement("div", "trip-row-main");
        const labelLine = createElement("div", "trip-label-line");

        const tripType = createElement(
            "span",
            "trip-type-label",
            getTypeLabel(trip.type)
        );

        const category = getTimeCategory(trip);

        const timingLabels = {
            soon: "حرکت نزدیک",
            scheduled: "زمان‌بندی‌شده",
            past: "زمان حرکت گذشته"
        };

        const timing = createElement(
            "span",
            `trip-timing${category === "soon" ? " is-soon" : ""}`,
            timingLabels[category]
        );

        labelLine.append(tripType, timing);

        const destination = createElement(
            "h3",
            "trip-destination",
            getDestination(trip)
        );

        const route = createElement("div", "trip-route");

        route.append(
            createElement("span", "trip-route-origin", "دانشگاه"),
            createElement("span", "trip-route-arrow", "←"),
            createElement(
                "span",
                "trip-route-target",
                getDestination(trip)
            )
        );

        main.append(labelLine, destination, route);

        const meta = createElement("div", "trip-row-meta");
        const owner = createElement("div", "trip-owner");

        owner.append(
            createIcon("user"),
            createElement("span", "", getOwnerName(trip))
        );

        const role = createElement(
            "div",
            "trip-meta-item",
            getRoleLabel(trip.role)
        );

        const departure = createElement("div", "trip-meta-item");

        departure.append(
            createIcon("calendar"),
            createElement(
                "span",
                "",
                formatDate(trip.departure_at)
            )
        );

        const capacity = createElement("div", "trip-meta-item");

        capacity.append(
            createIcon("users"),
            createElement(
                "span",
                "",
                formatCapacity(trip.max_companions)
            )
        );

        meta.append(owner, role, departure, capacity);

        const actions = createElement("div", "trip-row-actions");

        const detailsButton = createElement(
            "button",
            "trip-details-button",
            "جزئیات سفر"
        );

        detailsButton.type = "button";

        detailsButton.addEventListener("click", () => {
            openTripDetails(trip, state);
        });

        actions.append(
            detailsButton,
            createRequestAction(trip, state)
        );

        row.append(number, main, meta, actions);

        return row;
    }


    function renderTripList(state) {
        state.tripList.replaceChildren();

        const trips = getFilteredTrips(state);

        state.resultCount.textContent =
            `${trips.length.toLocaleString("fa-IR")} سفر`;

        if (!trips.length) {
            const empty = createElement("div", "discover-empty");

            empty.append(
                createIcon("location"),
                createElement(
                    "h3",
                    "",
                    "سفری با این مشخصات پیدا نشد."
                ),
                createElement(
                    "p",
                    "",
                    "فیلترها را تغییر بده یا زمان دیگری را بررسی کن."
                )
            );

            state.tripList.append(empty);
            return;
        }

        trips.forEach((trip, index) => {
            state.tripList.append(
                createTripRow(trip, index, state)
            );
        });
    }


    function applyFilters(state) {
        const formData = new FormData(state.form);

        const from = formData.get("from");
        const to = formData.get("to");

        if (from && to && from > to) {
            showNotice(
                state,
                "تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.",
                "warning"
            );

            return;
        }

        state.filters = {
            type: formData.get("type") || "all",
            role: formData.get("role") || "all",
            destination: formData.get("destination") || "",
            from: from || "",
            to: to || ""
        };

        clearNotice(state);
        renderTripList(state);
    }


    function resetFilters(state) {
        state.filters = {
            type: "all",
            role: "all",
            destination: "",
            from: "",
            to: ""
        };

        state.activeScope = "all";

        state.scopes.querySelectorAll("[data-scope]").forEach((button) => {
            const active = button.dataset.scope === "all";

            button.classList.toggle("is-active", active);
            button.setAttribute("aria-pressed", String(active));
        });

        clearNotice(state);
        renderTripList(state);
    }


    async function loadTrips(state) {
        if (state.disposed) {
            return;
        }

        if (state.controller) {
            state.controller.abort();
        }

        state.controller = new AbortController();

        const signal = state.controller.signal;

        clearNotice(state);
        renderLoading(state);

        try {
            if (state.context.isLocalPreview) {
                const preview = getPreviewData(state.context);

                state.trips = preview.trips;

                state.requestsMap = new Map(
                    preview.requests.map((request) => [
                        String(request.trip_id),
                        request
                    ])
                );

                state.requestsAvailable = true;

                renderTripList(state);
                syncRequestPolling(state);

                return;
            }

            const results = await Promise.allSettled([
                window.apiRequest("/api/trips", { signal }),
                window.apiRequest("/api/me/requests", { signal })
            ]);

            if (state.disposed || signal.aborted) {
                return;
            }

            if (results[0].status === "rejected") {
                throw results[0].reason;
            }

            state.trips = extractCollection(
                results[0].value,
                "trips"
            );

            state.requestsAvailable =
                results[1].status === "fulfilled";

            state.requestsMap = new Map();

            if (state.requestsAvailable) {
                const requests = extractCollection(
                    results[1].value,
                    "requests"
                );

                requests.forEach((request) => {
                    const tripId = getRequestTripId(request);

                    if (tripId) {
                        state.requestsMap.set(tripId, request);
                    }
                });
            }

            renderTripList(state);
            syncRequestPolling(state);

            if (!state.requestsAvailable) {
                showNotice(
                    state,
                    "وضعیت درخواست‌های قبلی دریافت نشد؛ برای جلوگیری از ارسال درخواست تکراری، ثبت درخواست جدید موقتاً غیرفعال است.",
                    "warning"
                );
            }

        } catch (error) {
            if (
                error.name === "AbortError" ||
                state.disposed
            ) {
                return;
            }

            renderError(state, error.message);
        }
    }


    function createDialog(state) {
        const dialog = createElement("dialog", "trip-dialog");
        dialog.id = "tripDialog";

        const shell = createElement("div", "trip-dialog-shell");
        const header = createElement("div", "trip-dialog-header");
        const headerText = createElement("div");

        headerText.append(
            createElement("span", "dialog-kicker", "اطلاعات سفر"),
            createElement("h2", "", "جزئیات مسیر")
        );

        const closeButton = createElement(
            "button",
            "dialog-close",
            "بستن"
        );

        closeButton.type = "button";
        closeButton.setAttribute(
            "aria-label",
            "بستن جزئیات سفر"
        );

        closeButton.append(createIcon("close"));

        closeButton.addEventListener("click", () => {
            dialog.close();
        });

        header.append(headerText, closeButton);

        const body = createElement("div", "trip-dialog-body");
        const footer = createElement("div", "trip-dialog-footer");

        shell.append(header, body, footer);
        dialog.append(shell);

        dialog.addEventListener("click", (event) => {
            if (event.target === dialog) {
                dialog.close();
            }
        });

        dialog.addEventListener("close", () => {
            state.detailRequestToken += 1;
            state.currentDialogTrip = null;
            state.currentDialogCompatibility = null;
        });

        state.dialog = dialog;
        state.dialogBody = body;
        state.dialogFooter = footer;

        return dialog;
    }


    function createDetailValue(label, value, iconName) {
        const item = createElement("div", "detail-value");

        if (iconName) {
            item.append(createIcon(iconName));
        }

        const content = createElement(
            "div",
            "detail-value-content"
        );

        content.append(
            createElement("span", "", label),
            createElement("strong", "", value)
        );

        item.append(content);

        return item;
    }


    function renderCompatibility(compatibility) {
        const section = createElement(
            "section",
            "compatibility-panel"
        );

        section.append(
            createElement(
                "span",
                "compatibility-kicker",
                "هماهنگی در سبک سفر"
            ),
            createElement("h3", "", "سازگاری روحیات")
        );

        const rawScore = Number(compatibility?.score);

        if (
            !compatibility ||
            !Number.isFinite(rawScore)
        ) {
            section.append(
                createElement(
                    "p",
                    "compatibility-unavailable",
                    "برای محاسبه سازگاری، ترجیحات سفر هر دو نفر باید کامل باشد."
                )
            );

            return section;
        }

        const score = Math.max(
            0,
            Math.min(100, Math.round(rawScore))
        );

        const scoreRow = createElement(
            "div",
            "compatibility-score-row"
        );

        scoreRow.append(
            createElement(
                "strong",
                "compatibility-score",
                `${score.toLocaleString("fa-IR")}٪`
            ),
            createElement(
                "span",
                "",
                "میزان سازگاری ترجیحات"
            )
        );

        const progress = createElement(
            "div",
            "compatibility-progress"
        );

        progress.setAttribute("role", "progressbar");
        progress.setAttribute("aria-valuemin", "0");
        progress.setAttribute("aria-valuemax", "100");
        progress.setAttribute("aria-valuenow", String(score));
        progress.setAttribute(
            "aria-label",
            "درصد سازگاری روحیات"
        );

        const progressValue = createElement(
            "span",
            "compatibility-progress-value"
        );

        progressValue.style.width = `${score}%`;

        progress.append(progressValue);
        section.append(scoreRow, progress);

        const reasons = Array.isArray(compatibility.reasons)
            ? compatibility.reasons
            : [];

        const reasonList = createElement(
            "ul",
            "compatibility-reasons"
        );

        reasons.forEach((reason) => {
            const message = typeof reason === "string"
                ? reason
                : reason?.text || reason?.message;

            if (message) {
                reasonList.append(
                    createElement("li", "", message)
                );
            }
        });

        if (reasonList.children.length) {
            section.append(reasonList);
        }

        const warnings = Array.isArray(compatibility.warnings)
            ? compatibility.warnings
            : [];

        warnings.forEach((warning) => {
            const message = typeof warning === "string"
                ? warning
                : warning?.message || warning?.text;

            if (message) {
                section.append(
                    createElement(
                        "p",
                        "compatibility-warning",
                        message
                    )
                );
            }
        });

        return section;
    }


    function renderTripDetails(trip, compatibility, state) {
        const body = state.dialogBody;
        const footer = state.dialogFooter;

        body.replaceChildren();
        footer.replaceChildren();

        const destinationName = getDestination(trip);

        const heading = createElement(
            "div",
            "detail-route-heading"
        );

        heading.append(
            createElement(
                "span",
                "detail-type",
                getTypeLabel(trip.type)
            ),
            createElement("h2", "", destinationName)
        );

        const route = createElement("div", "detail-route-line");

        const origin = createElement(
            "div",
            "detail-route-point"
        );

        origin.append(
            createIcon("university"),
            createElement("strong", "", "دانشگاه"),
            createElement("span", "", "مبدأ ثابت")
        );

        const destination = createElement(
            "div",
            "detail-route-point"
        );

        destination.append(
            createIcon("location"),
            createElement("strong", "", destinationName),
            createElement("span", "", "مقصد سفر")
        );

        route.append(origin, destination);

        const values = createElement("div", "detail-values");

        values.append(
            createDetailValue(
                "تاریخ و زمان حرکت",
                formatDate(trip.departure_at),
                "calendar"
            ),
            createDetailValue(
                "نقش ثبت‌کننده",
                getRoleLabel(trip.role),
                "user"
            ),
            createDetailValue(
                "ظرفیت همراهان",
                formatCapacity(trip.max_companions),
                "users"
            ),
            createDetailValue(
                "ثبت‌کننده سفر",
                getOwnerName(trip),
                "user"
            )
        );

        body.append(heading, route, values);

        if (trip.notes) {
            const notes = createElement("section", "detail-notes");

            notes.append(
                createElement("h3", "", "توضیحات ثبت‌کننده"),
                createElement("p", "", trip.notes)
            );

            body.append(notes);
        }

        body.append(renderCompatibility(compatibility));

        const requestState = getRequestState(trip, state);

        if (
            requestState.type === "accepted" &&
            requestState.id
        ) {
            const link = createElement(
                "a",
                "button button-primary",
                "مشاهده اطلاعات هماهنگی"
            );

            link.href =
                `#/connection/${encodeURIComponent(requestState.id)}`;

            footer.append(link);
            return;
        }

        if (requestState.type === "pending") {
            footer.append(
                createElement(
                    "p",
                    "dialog-request-state",
                    "درخواست تو در انتظار تأیید ثبت‌کننده است."
                )
            );

            const cancelButton = createElement(
                "button",
                "button button-outline dialog-cancel-button",
                "لغو درخواست"
            );

            cancelButton.type = "button";

            cancelButton.addEventListener("click", () => {
                cancelJoinRequest(
                    trip,
                    requestState.request,
                    cancelButton,
                    state
                );
            });

            footer.append(cancelButton);
            return;
        }

        if (requestState.type === "none") {
            const requestButton = createElement(
                "button",
                "button button-primary",
                "درخواست هم‌سفر شدن"
            );

            requestButton.type = "button";

            requestButton.addEventListener("click", () => {
                sendJoinRequest(trip, requestButton, state);
            });

            footer.append(requestButton);
            return;
        }

        const messages = {
            rejected: "درخواست این سفر قبلاً رد شده است.",
            owner: "این سفر توسط حساب تو ثبت شده است.",
            unknown: "برای بررسی وضعیت درخواست، دوباره تلاش کن.",
            accepted: "درخواست پذیرفته شده است."
        };

        footer.append(
            createElement(
                "p",
                "dialog-request-state",
                messages[requestState.type] || messages.unknown
            )
        );
    }


    async function openTripDetails(trip, state) {
        const token = ++state.detailRequestToken;

        state.currentDialogTrip = trip;
        state.currentDialogCompatibility = null;

        state.dialogBody.replaceChildren(
            createElement(
                "div",
                "discover-loading",
                "در حال دریافت جزئیات سفر..."
            )
        );

        state.dialogFooter.replaceChildren();

        if (!state.dialog.open) {
            state.dialog.showModal();
        }

        try {
            let result;

            if (state.context.isLocalPreview) {
                result = {
                    trip,
                    compatibility: {
                        score: 85,
                        reasons: [
                            "هر دو موسیقی را ترجیح می‌دهید.",
                            "میزان تمایل به گفت‌وگو در هر دو نفر مشابه است.",
                            "سبک سفر شما هماهنگی بالایی دارد."
                        ],
                        warnings: []
                    }
                };

            } else {
                result = await window.apiRequest(
                    `/api/trips/${encodeURIComponent(getTripId(trip))}`
                );
            }

            if (
                state.disposed ||
                token !== state.detailRequestToken ||
                !state.dialog.open
            ) {
                return;
            }

            const detailedTrip = result?.trip || result;
            const compatibility =
                result?.compatibility ??
                detailedTrip?.compatibility ??
                null;

            if (!getTripId(detailedTrip)) {
                throw new Error("اطلاعات این سفر معتبر نیست.");
            }

            state.currentDialogTrip = detailedTrip;
            state.currentDialogCompatibility = compatibility;

            renderTripDetails(
                detailedTrip,
                compatibility,
                state
            );

        } catch (error) {
            if (
                state.disposed ||
                token !== state.detailRequestToken ||
                !state.dialog.open
            ) {
                return;
            }

            state.dialogBody.replaceChildren(
                createElement(
                    "p",
                    "dialog-error",
                    error.message || "دریافت جزئیات سفر انجام نشد."
                )
            );
        }
    }


    async function sendJoinRequest(trip, button, state) {
        if (state.disposed) {
            return;
        }

        if (
            !state.requestsAvailable &&
            !state.context.isLocalPreview
        ) {
            showNotice(
                state,
                "وضعیت درخواست‌های قبلی در دسترس نیست. ابتدا دوباره تلاش کن.",
                "warning"
            );

            return;
        }

        const tripId = String(getTripId(trip));
        const existingRequest = state.requestsMap.get(tripId);
        const existingStatus = String(
            existingRequest?.status || ""
        ).toLowerCase();

        if (
            (
                existingRequest &&
                !["cancelled", "canceled"].includes(existingStatus)
            ) ||
            state.sendingTripIds.has(tripId)
        ) {
            return;
        }

        if (getTimeCategory(trip) === "past") {
            showNotice(
                state,
                "زمان حرکت این سفر گذشته است.",
                "warning"
            );

            return;
        }

        state.sendingTripIds.add(tripId);

        const previousLabel = button.textContent;

        button.disabled = true;
        button.textContent = "در حال ارسال...";

        try {
            let result;

            if (state.context.isLocalPreview) {
                result = {
                    request: {
                        id: `preview-request-${Date.now()}`,
                        trip_id: tripId,
                        status: "pending",
                        created_at: new Date().toISOString()
                    }
                };

            } else {
                result = await window.apiRequest(
                    `/api/trips/${encodeURIComponent(tripId)}/requests`,
                    {
                        method: "POST",
                        body: {}
                    }
                );
            }

            if (state.disposed) {
                return;
            }

            const returnedRequest =
                result?.request ||
                result ||
                {};

            const request = {
                ...returnedRequest,
                trip_id: returnedRequest.trip_id || tripId,
                status: returnedRequest.status || "pending"
            };

            state.requestsMap.set(tripId, request);

            renderTripList(state);

            if (
                state.dialog.open &&
                state.currentDialogTrip &&
                String(getTripId(state.currentDialogTrip)) === tripId
            ) {
                renderTripDetails(
                    state.currentDialogTrip,
                    state.currentDialogCompatibility,
                    state
                );
            }

            showNotice(
                state,
                "درخواست هم‌سفری با موفقیت ثبت شد و منتظر بررسی ثبت‌کننده است.",
                "success"
            );

            syncRequestPolling(state);

        } catch (error) {
            if (state.disposed) {
                return;
            }

            button.disabled = false;
            button.textContent = previousLabel;

            showNotice(
                state,
                error.message || "ارسال درخواست انجام نشد. دوباره تلاش کن.",
                "error"
            );

        } finally {
            state.sendingTripIds.delete(tripId);
        }
    }


    async function cancelJoinRequest(trip, request, button, state) {
        const requestId = getRequestId(request);
        const tripId = String(getTripId(trip));

        if (!requestId) {
            showNotice(
                state,
                "شناسه درخواست برای لغو در دسترس نیست.",
                "error"
            );

            return;
        }

        if (
            request.status !== "pending" ||
            state.cancelingRequestIds.has(String(requestId))
        ) {
            return;
        }

        const confirmed = window.confirm(
            "آیا از لغو درخواست هم‌سفری خود اطمینان داری؟"
        );

        if (!confirmed) {
            return;
        }

        state.cancelingRequestIds.add(String(requestId));

        const previousLabel = button.textContent;

        button.disabled = true;
        button.textContent = "در حال لغو...";

        try {
            if (!state.context.isLocalPreview) {
                await window.apiRequest(
                    `/api/requests/${encodeURIComponent(requestId)}`,
                    {
                        method: "DELETE"
                    }
                );
            }

            if (state.disposed) {
                return;
            }

            state.requestsMap.delete(tripId);

            renderTripList(state);

            if (
                state.dialog.open &&
                state.currentDialogTrip &&
                String(getTripId(state.currentDialogTrip)) === tripId
            ) {
                renderTripDetails(
                    state.currentDialogTrip,
                    state.currentDialogCompatibility,
                    state
                );
            }

            showNotice(
                state,
                "درخواست هم‌سفری لغو شد. اکنون می‌توانی در صورت تمایل دوباره درخواست بفرستی.",
                "success"
            );

            syncRequestPolling(state);

        } catch (error) {
            if (state.disposed) {
                return;
            }

            button.disabled = false;
            button.textContent = previousLabel;

            showNotice(
                state,
                error.message || "لغو درخواست انجام نشد. دوباره تلاش کن.",
                "error"
            );

        } finally {
            state.cancelingRequestIds.delete(String(requestId));
        }
    }


    async function refreshRequestStatuses(state) {
        if (
            state.disposed ||
            state.context.isLocalPreview ||
            document.visibilityState !== "visible" ||
            !state.requestsAvailable ||
            state.pollInFlight
        ) {
            return;
        }

        state.pollInFlight = true;

        try {
            const result = await window.apiRequest(
                "/api/me/requests"
            );

            if (state.disposed) {
                return;
            }

            const requests = extractCollection(
                result,
                "requests"
            );

            const previousMap = state.requestsMap;
            const updatedMap = new Map();

            let newlyAcceptedRequest = null;
            let statusChanged = false;

            requests.forEach((request) => {
                const tripId = getRequestTripId(request);

                if (!tripId) {
                    return;
                }

                updatedMap.set(tripId, request);

                const previous = previousMap.get(tripId);

                if (previous?.status !== request.status) {
                    statusChanged = true;
                }

                if (
                    previous?.status === "pending" &&
                    request.status === "accepted" &&
                    getRequestId(request)
                ) {
                    newlyAcceptedRequest = request;
                }

                if (
                    previous?.status === "pending" &&
                    request.status === "rejected"
                ) {
                    showNotice(
                        state,
                        "یکی از درخواست‌های هم‌سفری تو توسط ثبت‌کننده رد شده است.",
                        "warning"
                    );
                }
            });

            state.requestsMap = updatedMap;

            if (newlyAcceptedRequest) {
                location.hash =
                    `#/connection/${encodeURIComponent(
                        getRequestId(newlyAcceptedRequest)
                    )}`;

                return;
            }

            if (statusChanged) {
                renderTripList(state);

                if (
                    state.dialog.open &&
                    state.currentDialogTrip
                ) {
                    renderTripDetails(
                        state.currentDialogTrip,
                        state.currentDialogCompatibility,
                        state
                    );
                }
            }

            syncRequestPolling(state);

        } catch {
            // Keep the last known request states when polling fails.
        } finally {
            state.pollInFlight = false;
        }
    }


    function stopRequestPolling(state) {
        if (state.pollTimer) {
            window.clearInterval(state.pollTimer);
            state.pollTimer = null;
        }

        if (state.visibilityHandler) {
            document.removeEventListener(
                "visibilitychange",
                state.visibilityHandler
            );

            state.visibilityHandler = null;
        }
    }


    function startRequestPolling(state) {
        if (
            state.context.isLocalPreview ||
            state.disposed ||
            state.pollTimer
        ) {
            return;
        }

        state.pollTimer = window.setInterval(() => {
            refreshRequestStatuses(state);
        }, POLLING_INTERVAL);

        state.visibilityHandler = () => {
            if (document.visibilityState === "visible") {
                refreshRequestStatuses(state);
            }
        };

        document.addEventListener(
            "visibilitychange",
            state.visibilityHandler
        );
    }


    function syncRequestPolling(state) {
        if (state.context.isLocalPreview || state.disposed) {
            stopRequestPolling(state);
            return;
        }

        const hasPendingRequests = Array.from(
            state.requestsMap.values()
        ).some((request) => {
            return String(request.status).toLowerCase() === "pending";
        });

        if (hasPendingRequests) {
            startRequestPolling(state);
        } else {
            stopRequestPolling(state);
        }
    }


    function initializeView(container, context) {
        container.replaceChildren();

        const state = {
            context,

            trips: [],
            requestsMap: new Map(),
            requestsAvailable: false,

            activeScope: "all",

            filters: {
                type: "all",
                role: "all",
                destination: "",
                from: "",
                to: ""
            },

            sendingTripIds: new Set(),
            cancelingRequestIds: new Set(),

            controller: null,

            pollTimer: null,
            visibilityHandler: null,
            pollInFlight: false,

            disposed: false,

            detailRequestToken: 0,
            currentDialogTrip: null,
            currentDialogCompatibility: null,

            form: null,
            scopes: null,
            tripList: null,
            resultCount: null,
            notice: null,

            dialog: null,
            dialogBody: null,
            dialogFooter: null
        };

        const page = createElement(
            "section",
            "discover-page"
        );

        const heading = createElement(
            "div",
            "discover-heading"
        );

        const headingContent = createElement("div");

        headingContent.append(
            createElement(
                "span",
                "discover-kicker",
                "مسیرهای دانشگاهی"
            ),
            createElement(
                "h1",
                "",
                "مقصد بعدی‌ات را پیدا کن."
            ),
            createElement(
                "p",
                "",
                "سفرها را بر اساس مقصد، زمان حرکت و نوع همراهی بررسی کن."
            )
        );

        const headingNote = createElement(
            "div",
            "discover-heading-note"
        );

        headingNote.append(
            createElement(
                "span",
                "",
                "نقطه آغاز تمام سفرها"
            ),
            createElement("strong", "", "دانشگاه")
        );

        heading.append(headingContent, headingNote);

        const filterSection = createElement(
            "section",
            "discover-filter-section"
        );

        const filterHeading = createElement(
            "div",
            "filter-section-heading"
        );

        filterHeading.append(
            createElement(
                "h2",
                "",
                "مسیر موردنظرت را مشخص کن"
            ),
            createElement(
                "span",
                "",
                "فیلترها به‌صورت هم‌زمان اعمال می‌شوند."
            )
        );

        state.form = buildFilterForm();

        filterSection.append(filterHeading, state.form);

        const resultHeader = createElement(
            "div",
            "discover-result-header"
        );

        state.scopes = createScopeTabs();

        state.resultCount = createElement(
            "span",
            "discover-result-count",
            "در حال بارگذاری"
        );

        resultHeader.append(state.scopes, state.resultCount);

        state.notice = createElement(
            "div",
            "discover-notice"
        );

        state.notice.hidden = true;

        state.tripList = createElement(
            "div",
            "discover-trip-list"
        );

        createDialog(state);

        page.append(
            heading,
            filterSection,
            resultHeader,
            state.notice,
            state.tripList,
            state.dialog
        );

        container.append(page);

        state.form.addEventListener("submit", (event) => {
            event.preventDefault();
            applyFilters(state);
        });

        state.form.addEventListener("reset", () => {
            window.setTimeout(() => {
                if (!state.disposed) {
                    resetFilters(state);
                }
            }, 0);
        });

        state.scopes.addEventListener("click", (event) => {
            const button = event.target.closest("[data-scope]");

            if (!button) {
                return;
            }

            state.activeScope = button.dataset.scope;

            state.scopes.querySelectorAll("[data-scope]").forEach((tab) => {
                const active = tab === button;

                tab.classList.toggle("is-active", active);

                tab.setAttribute(
                    "aria-pressed",
                    String(active)
                );
            });

            renderTripList(state);
        });

        loadTrips(state);

        return () => {
            state.disposed = true;

            if (state.controller) {
                state.controller.abort();
            }

            state.detailRequestToken += 1;

            stopRequestPolling(state);

            if (state.dialog?.open) {
                state.dialog.close();
            }
        };
    }


    return {
        render: initializeView
    };

})();
