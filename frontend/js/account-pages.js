"use strict";

window.accountPagesView = (() => {
    const MAX_TRIP_LOOKUPS = 20;

    const TRIP_FILTERS = [
        { id: "all", label: "همه سفرها" },
        { id: "active", label: "فعال و پیش‌رو" },
        { id: "past", label: "گذشته و بسته" }
    ];

    const REQUEST_FILTERS = [
        { id: "all", label: "همه درخواست‌ها" },
        { id: "pending", label: "در انتظار پاسخ" },
        { id: "accepted", label: "پذیرفته‌شده" },
        { id: "closed", label: "مختومه" }
    ];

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


    function getTripId(trip) {
        return trip?.id ?? trip?.ID ?? null;
    }


    function getRequestId(request) {
        return request?.id ?? request?.ID ?? null;
    }


    function getRequestTripId(request) {
        return request?.trip_id ??
            request?.trip?.id ??
            request?.Trip?.ID ??
            request?.trip_summary?.id ??
            null;
    }


    function getDestination(trip, request = null) {
        return trip?.destination_city ||
            trip?.destination_text ||
            request?.destination_city ||
            request?.destination_text ||
            "مقصد مشخص‌نشده";
    }


    function getTripTypeLabel(type) {
        return type === "inter_city"
            ? "سفر بین‌شهری"
            : type === "intra_city"
                ? "سفر درون‌شهری"
                : "نوع سفر مشخص نشده";
    }


    function getRoleLabel(role) {
        if (role === "driver") {
            return "راننده";
        }

        if (role === "passenger") {
            return "مسافر";
        }

        return "نقش مشخص نشده";
    }


    function getTripStatus(trip) {
        const status = String(trip?.status || "").toLowerCase();
        const departure = new Date(trip?.departure_at || "").getTime();

        if (["cancelled", "canceled"].includes(status)) {
            return { key: "cancelled", label: "لغوشده" };
        }

        if (["closed", "completed", "finished"].includes(status)) {
            return { key: "closed", label: "بسته‌شده" };
        }

        if (status === "active" || status === "open") {
            if (Number.isFinite(departure) && departure < Date.now()) {
                return { key: "past", label: "زمان سفر گذشته" };
            }

            return { key: "active", label: "فعال" };
        }

        return { key: "default", label: "وضعیت نامشخص" };
    }


    function getRequestStatus(request) {
        const status = String(request?.status || "").toLowerCase();

        if (["accepted", "approved"].includes(status)) {
            return { key: "accepted", label: "پذیرفته‌شده" };
        }

        if (["pending", "waiting"].includes(status)) {
            return { key: "pending", label: "در انتظار پاسخ" };
        }

        if (["rejected", "declined"].includes(status)) {
            return { key: "rejected", label: "ردشده" };
        }

        if (["cancelled", "canceled", "withdrawn"].includes(status)) {
            return { key: "cancelled", label: "انصراف‌داده‌شده" };
        }

        if (["expired", "closed"].includes(status)) {
            return { key: "expired", label: "پایان‌یافته" };
        }

        return { key: "unknown", label: "وضعیت نامشخص" };
    }


    function createPageHeading(kicker, title, description, action) {
        const heading = createElement("section", "account-page-heading");
        const copy = createElement("div", "account-page-heading-copy");

        copy.append(
            createElement("span", "account-page-kicker", kicker),
            createElement("h1", "", title),
            createElement("p", "", description)
        );

        heading.append(copy);

        if (action) {
            heading.append(action);
        }

        return heading;
    }


    function createRefreshButton(onClick) {
        const button = createElement(
            "button",
            "account-refresh-button",
            "به‌روزرسانی"
        );

        button.type = "button";
        button.addEventListener("click", onClick);

        return button;
    }


    function createFilterBar(filters, activeFilter, dataAttribute, onChange) {
        const bar = createElement("div", "account-filter-bar");

        filters.forEach((filter) => {
            const button = createElement(
                "button",
                `account-filter${filter.id === activeFilter ? " is-active" : ""}`,
                filter.label
            );

            button.type = "button";
            button.dataset[dataAttribute] = filter.id;
            button.setAttribute(
                "aria-pressed",
                String(filter.id === activeFilter)
            );
            button.addEventListener("click", () => onChange(filter.id));

            bar.append(button);
        });

        return bar;
    }


    function createSearchInput(placeholder, onInput) {
        const wrapper = createElement("label", "account-search");
        const input = createElement("input", "");

        input.type = "search";
        input.placeholder = placeholder;
        input.setAttribute("aria-label", placeholder);
        input.autocomplete = "off";
        input.addEventListener("input", () => onInput(input.value));

        wrapper.append(input);

        return { wrapper, input };
    }


    function createNotice() {
        const notice = createElement("div", "account-notice");
        notice.hidden = true;
        notice.setAttribute("role", "status");
        notice.setAttribute("aria-live", "polite");

        return notice;
    }


    function setNotice(notice, message, type = "success") {
        notice.textContent = message;
        notice.className = `account-notice is-${type}`;
        notice.hidden = false;
    }


    function clearNotice(notice) {
        notice.textContent = "";
        notice.hidden = true;
        notice.className = "account-notice";
    }


    function createMetaItem(label, value) {
        const item = createElement("div", "account-meta-item");

        item.append(
            createElement("span", "", label),
            createElement("strong", "", value || "ثبت نشده")
        );

        return item;
    }


    function createEmptyState(title, description, href, linkLabel) {
        const empty = createElement("div", "account-empty-state");

        empty.append(
            createElement("span", "account-empty-mark", "＋"),
            createElement("strong", "", title),
            createElement("p", "", description)
        );

        if (href && linkLabel) {
            const link = createElement("a", "account-empty-link", linkLabel);
            link.href = href;
            empty.append(link);
        }

        return empty;
    }


    function createLoadingState(message) {
        const loading = createElement("div", "account-loading", message);
        loading.setAttribute("role", "status");

        return loading;
    }


    function createErrorState(message, onRetry) {
        const error = createElement("div", "account-error");

        error.append(
            createElement("strong", "", "دریافت اطلاعات ناموفق بود."),
            createElement("p", "", message)
        );

        const retry = createElement(
            "button",
            "account-retry-button",
            "تلاش دوباره"
        );

        retry.type = "button";
        retry.addEventListener("click", onRetry);
        error.append(retry);

        return error;
    }


    function createTripCard(trip) {
        const card = createElement("article", "account-card trip-account-card");
        const status = getTripStatus(trip);
        const id = getTripId(trip);
        const destination = getDestination(trip);
        const cardHeader = createElement("div", "account-card-header");

        const type = createElement(
            "span",
            "account-card-eyebrow",
            getTripTypeLabel(trip.type)
        );

        const statusBadge = createElement(
            "span",
            `account-status status-${status.key}`,
            status.label
        );

        cardHeader.append(type, statusBadge);

        const title = createElement(
            "h2",
            "account-card-title",
            `سفر به ${destination}`
        );

        const meta = createElement("div", "account-meta-grid");
        const departure = formatDate(trip.departure_at);

        meta.append(
            createMetaItem("زمان حرکت", departure),
            createMetaItem("نقش ثبت‌شده", getRoleLabel(trip.role))
        );

        const hasCapacity =
            trip.max_companions !== null &&
            trip.max_companions !== undefined &&
            trip.max_companions !== "";

        const capacity = Number(trip.max_companions);

        if (hasCapacity && Number.isFinite(capacity) && capacity >= 0) {
            meta.append(
                createMetaItem(
                    "ظرفیت همراهان",
                    `${capacity.toLocaleString("fa-IR")} نفر`
                )
            );
        }

        const actions = createElement("div", "account-card-actions");

        if (id !== null && id !== undefined) {
            const lobbyLink = createElement(
                "a",
                "account-primary-link",
                "مدیریت لابی"
            );

            lobbyLink.href = `#/lobby/${encodeURIComponent(id)}`;
            actions.append(lobbyLink);
        }

        card.append(cardHeader, title, meta, actions);

        return card;
    }


    function getTripMatchesFilter(trip, filter) {
        const status = getTripStatus(trip);

        if (filter === "active") {
            return status.key === "active";
        }

        if (filter === "past") {
            return ["past", "closed", "cancelled"].includes(status.key);
        }

        return true;
    }


    function renderTripsList(state) {
        const filtered = state.trips
            .filter((trip) => getTripMatchesFilter(trip, state.filter))
            .filter((trip) => {
                if (!state.query) {
                    return true;
                }

                const searchable = [
                    getDestination(trip),
                    getTripTypeLabel(trip.type),
                    getRoleLabel(trip.role)
                ].join(" ").toLocaleLowerCase("fa-IR");

                return searchable.includes(state.query);
            })
            .sort((first, second) => {
                const firstDate = new Date(first.departure_at || 0).getTime();
                const secondDate = new Date(second.departure_at || 0).getTime();
                const firstUpcoming = getTripStatus(first).key === "active";
                const secondUpcoming = getTripStatus(second).key === "active";

                if (firstUpcoming !== secondUpcoming) {
                    return firstUpcoming ? -1 : 1;
                }

                return firstUpcoming
                    ? firstDate - secondDate
                    : secondDate - firstDate;
            });

        state.list.replaceChildren();
        state.count.textContent = `${filtered.length.toLocaleString("fa-IR")} سفر`;

        if (!filtered.length) {
            const hasTrips = state.trips.length > 0;

            state.list.append(
                createEmptyState(
                    hasTrips
                        ? "سفری با این مشخصات پیدا نشد."
                        : "هنوز سفری ثبت نکرده‌ای.",
                    hasTrips
                        ? "فیلتر یا عبارت جست‌وجو را تغییر بده."
                        : "با ثبت اولین سفر، لابی اختصاصی آن برای مدیریت همراهان ساخته می‌شود.",
                    hasTrips ? "" : "#/create-trip",
                    hasTrips ? "" : "ثبت سفر جدید"
                )
            );

            return;
        }

        filtered.forEach((trip) => {
            state.list.append(createTripCard(trip));
        });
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

        state.list.replaceChildren(
            createLoadingState("در حال دریافت سفرهای تو...")
        );

        state.refreshButton.disabled = true;
        clearNotice(state.notice);

        try {
            let trips;

            if (state.context.isLocalPreview) {
                const now = Date.now();

                const savedTrips = [];
                const storagePrefix = "payesafar-preview-trip-";

                try {
                    for (
                        let index = 0;
                        index < sessionStorage.length;
                        index += 1
                    ) {
                        const key = sessionStorage.key(index);

                        if (!key?.startsWith(storagePrefix)) {
                            continue;
                        }

                        const savedTrip = JSON.parse(
                            sessionStorage.getItem(key)
                        );

                        if (savedTrip?.id) {
                            savedTrips.push(savedTrip);
                        }
                    }
                } catch {
                    // Preview remains available when browser storage is restricted.
                }

                trips = [
                    {
                        id: "preview-owned-trip-01",
                        type: "inter_city",
                        role: "driver",
                        destination_city: "اصفهان",
                        departure_at: new Date(
                            now + 2 * 86400000
                        ).toISOString(),
                        max_companions: 3,
                        status: "active"
                    },
                    {
                        id: "preview-owned-trip-02",
                        type: "intra_city",
                        role: "passenger",
                        destination_text: "ایستگاه راه‌آهن",
                        departure_at: new Date(
                            now - 3 * 86400000
                        ).toISOString(),
                        max_companions: 2,
                        status: "closed"
                    },
                    ...savedTrips
                ];
            } else {
                const result = await window.apiRequest(
                    "/api/me/trips",
                    { signal }
                );

                trips = extractCollection(result, "trips");
            }

            if (state.disposed || signal.aborted) {
                return;
            }

            state.trips = trips;
            renderTripsList(state);

        } catch (error) {
            if (error.name === "AbortError" || state.disposed) {
                return;
            }

            state.list.replaceChildren(
                createErrorState(error.message, () => loadTrips(state))
            );

            state.count.textContent = "نامشخص";

        } finally {
            if (!state.disposed && !signal.aborted) {
                state.refreshButton.disabled = false;
            }
        }
    }


    function renderTrips(container, context) {
        const state = {
            context,
            trips: [],
            filter: "all",
            query: "",
            disposed: false,
            controller: null,
            refreshButton: null,
            filterBar: null,
            list: null,
            count: null,
            notice: null
        };

        const page = createElement("section", "account-page trips-page");

        state.notice = createNotice();
        state.refreshButton = createRefreshButton(() => loadTrips(state));

        page.append(
            createPageHeading(
                "مدیریت مسیرها",
                "سفرهای من",
                "سفرهایی را که ثبت کرده‌ای ببین و از همین‌جا وارد لابی مدیریت همراهان شو.",
                state.refreshButton
            ),
            state.notice
        );

        const toolbar = createElement("div", "account-toolbar");

        function handleFilterChange(filter) {
            state.filter = filter;

            state.filterBar = createFilterBar(
                TRIP_FILTERS,
                state.filter,
                "tripFilter",
                handleFilterChange
            );

            toolbar.replaceChild(
                state.filterBar,
                toolbar.firstElementChild
            );

            renderTripsList(state);
        }

        state.filterBar = createFilterBar(
            TRIP_FILTERS,
            state.filter,
            "tripFilter",
            handleFilterChange
        );

        const search = createSearchInput(
            "جست‌وجو بر اساس مقصد...",
            (value) => {
                state.query = value.trim().toLocaleLowerCase("fa-IR");
                renderTripsList(state);
            }
        );

        const summary = createElement("div", "account-list-summary");

        summary.append(
            createElement("h2", "", "فهرست سفرها"),
            state.count = createElement(
                "span",
                "account-list-count",
                "در حال دریافت"
            )
        );

        state.list = createElement("div", "account-card-list");

        toolbar.append(state.filterBar, search.wrapper);
        page.append(toolbar, summary, state.list);
        container.replaceChildren(page);

        loadTrips(state);

        return () => {
            state.disposed = true;

            if (state.controller) {
                state.controller.abort();
            }
        };
    }


    function getEmbeddedTrip(request) {
        return request?.trip ||
            request?.Trip ||
            request?.trip_summary ||
            request?.trip_details ||
            null;
    }


    function hasTripSummary(trip) {
        return Boolean(
            trip?.destination_city ||
            trip?.destination_text
        );
    }


    async function attachTripDetails(requests, signal) {
        const tripMap = new Map();
        const idsToLoad = new Set();

        requests.forEach((request) => {
            const embeddedTrip = getEmbeddedTrip(request);
            const tripId = getRequestTripId(request);

            if (tripId && hasTripSummary(embeddedTrip)) {
                tripMap.set(String(tripId), embeddedTrip);
            } else if (tripId) {
                idsToLoad.add(String(tripId));
            }
        });

        const ids = Array.from(idsToLoad).slice(0, MAX_TRIP_LOOKUPS);

        const results = await Promise.allSettled(
            ids.map(async (tripId) => {
                const result = await window.apiRequest(
                    `/api/trips/${encodeURIComponent(tripId)}`,
                    { signal }
                );

                return {
                    tripId,
                    trip: result?.trip || result
                };
            })
        );

        results.forEach((result) => {
            if (result.status === "fulfilled") {
                tripMap.set(result.value.tripId, result.value.trip);
            }
        });

        return requests.map((request) => {
            const tripId = getRequestTripId(request);
            const embeddedTrip = getEmbeddedTrip(request);

            const trip = tripId
                ? tripMap.get(String(tripId)) || embeddedTrip
                : embeddedTrip;

            return {
                ...request,
                _trip: trip || null
            };
        });
    }


    function getRequestMatchesFilter(request, filter) {
        const status = getRequestStatus(request).key;

        if (filter === "pending" || filter === "accepted") {
            return status === filter;
        }

        if (filter === "closed") {
            return ["rejected", "cancelled", "expired"].includes(status);
        }

        return true;
    }


    function createRequestCard(request, state) {
        const card = createElement(
            "article",
            "account-card request-account-card"
        );

        const trip = request._trip || getEmbeddedTrip(request);
        const status = getRequestStatus(request);
        const requestId = getRequestId(request);
        const destination = getDestination(trip, request);
        const header = createElement("div", "account-card-header");

        const eyebrow = createElement(
            "span",
            "account-card-eyebrow",
            "درخواست هم‌سفری"
        );

        const badge = createElement(
            "span",
            `account-status status-${status.key}`,
            status.label
        );

        header.append(eyebrow, badge);

        const title = createElement(
            "h2",
            "account-card-title",
            `درخواست سفر به ${destination}`
        );

        const meta = createElement("div", "account-meta-grid");

        meta.append(
            createMetaItem(
                "زمان حرکت",
                formatDate(trip?.departure_at)
            ),
            createMetaItem(
                "نوع سفر",
                getTripTypeLabel(trip?.type)
            ),
            createMetaItem(
                "زمان ارسال درخواست",
                formatDate(request.created_at)
            )
        );

        const actions = createElement("div", "account-card-actions");

        if (status.key === "accepted" && requestId !== null) {
            const connectionLink = createElement(
                "a",
                "account-primary-link",
                "مشاهده اطلاعات هماهنگی"
            );

            connectionLink.href =
                `#/connection/${encodeURIComponent(requestId)}`;

            actions.append(connectionLink);
        }

        if (
            ["pending", "accepted"].includes(status.key) &&
            requestId !== null
        ) {
            const cancelButton = createElement(
                "button",
                "account-secondary-button",
                state.cancelingIds.has(String(requestId))
                    ? "در حال ثبت انصراف..."
                    : "انصراف از درخواست"
            );

            cancelButton.type = "button";
            cancelButton.disabled =
                state.cancelingIds.has(String(requestId));

            cancelButton.dataset.cancelRequest = String(requestId);

            cancelButton.addEventListener("click", () => {
                cancelRequest(request, state, cancelButton);
            });

            actions.append(cancelButton);
        }

        card.append(header, title, meta, actions);

        return card;
    }


    function renderRequestsList(state) {
        const filtered = state.requests
            .filter((request) => {
                return getRequestMatchesFilter(request, state.filter);
            })
            .filter((request) => {
                if (!state.query) {
                    return true;
                }

                const trip = request._trip || getEmbeddedTrip(request);

                const searchable = [
                    getDestination(trip, request),
                    getTripTypeLabel(trip?.type),
                    getRequestStatus(request).label
                ].join(" ").toLocaleLowerCase("fa-IR");

                return searchable.includes(state.query);
            })
            .sort((first, second) => {
                return new Date(second.created_at || 0) -
                    new Date(first.created_at || 0);
            });

        state.list.replaceChildren();

        state.count.textContent =
            `${filtered.length.toLocaleString("fa-IR")} درخواست`;

        if (!filtered.length) {
            const hasRequests = state.requests.length > 0;

            state.list.append(
                createEmptyState(
                    hasRequests
                        ? "درخواستی با این وضعیت پیدا نشد."
                        : "هنوز درخواستی ارسال نکرده‌ای.",
                    hasRequests
                        ? "فیلتر یا عبارت جست‌وجو را تغییر بده."
                        : "از بخش پیدا کردن سفر می‌توانی مسیرهای فعال را ببینی و برای همراهی درخواست بفرستی.",
                    hasRequests ? "" : "#/discover",
                    hasRequests ? "" : "پیدا کردن سفر"
                )
            );

            return;
        }

        filtered.forEach((request) => {
            state.list.append(createRequestCard(request, state));
        });
    }


    async function cancelRequest(request, state, button) {
        const requestId = getRequestId(request);
        const status = getRequestStatus(request).key;

        if (
            !requestId ||
            state.cancelingIds.has(String(requestId))
        ) {
            return;
        }

        const confirmation = status === "accepted"
            ? "با انصراف از درخواست پذیرفته‌شده، دسترسی تو به اطلاعات تماس از بین می‌رود و جایگاهت آزاد می‌شود. اگر فهرست انتظار وجود داشته باشد، نفر بعدی می‌تواند جایگزین شود. ادامه می‌دهی؟"
            : "از درخواست هم‌سفری انصراف می‌دهی؟";

        if (!window.confirm(confirmation)) {
            return;
        }

        state.cancelingIds.add(String(requestId));
        button.disabled = true;
        button.textContent = "در حال ثبت انصراف...";

        try {
            if (!state.context.isLocalPreview) {
                await window.apiRequest(
                    `/api/requests/${encodeURIComponent(requestId)}`,
                    { method: "DELETE" }
                );
            }

            request.status = "cancelled";
            request.cancelled_at = new Date().toISOString();

            state.cancelingIds.delete(String(requestId));

            setNotice(
                state.notice,
                status === "accepted"
                    ? "انصراف ثبت شد. جایگاه آزادشده در لابی به‌روزرسانی می‌شود و در صورت وجود صف انتظار، نفر بعدی می‌تواند جایگزین شود."
                    : "درخواست هم‌سفری با موفقیت لغو شد.",
                "success"
            );

            renderRequestsList(state);

        } catch (error) {
            state.cancelingIds.delete(String(requestId));
            button.disabled = false;
            button.textContent = "انصراف از درخواست";

            setNotice(
                state.notice,
                error.message || "ثبت انصراف انجام نشد. دوباره تلاش کن.",
                "error"
            );
        }
    }


    async function loadRequests(state) {
        if (state.disposed) {
            return;
        }

        if (state.controller) {
            state.controller.abort();
        }

        state.controller = new AbortController();
        const signal = state.controller.signal;

        state.list.replaceChildren(
            createLoadingState("در حال دریافت درخواست‌های تو...")
        );

        state.refreshButton.disabled = true;
        clearNotice(state.notice);

        try {
            let requests;

            if (state.context.isLocalPreview) {
                const now = Date.now();

                requests = [
                    {
                        id: "preview-request-pending",
                        status: "pending",
                        created_at: new Date(
                            now - 60 * 60 * 1000
                        ).toISOString(),
                        trip_id: "preview-request-trip-01",
                        trip: {
                            id: "preview-request-trip-01",
                            type: "inter_city",
                            destination_city: "شیراز",
                            departure_at: new Date(
                                now + 3 * 86400000
                            ).toISOString()
                        }
                    },
                    {
                        id: "preview-request-accepted",
                        status: "accepted",
                        created_at: new Date(
                            now - 2 * 86400000
                        ).toISOString(),
                        trip_id: "preview-request-trip-02",
                        trip: {
                            id: "preview-request-trip-02",
                            type: "intra_city",
                            destination_text: "پایانه مسافربری",
                            departure_at: new Date(
                                now + 5 * 60 * 60 * 1000
                            ).toISOString()
                        }
                    },
                    {
                        id: "preview-request-rejected",
                        status: "rejected",
                        created_at: new Date(
                            now - 5 * 86400000
                        ).toISOString(),
                        trip_id: "preview-request-trip-03",
                        trip: {
                            id: "preview-request-trip-03",
                            type: "inter_city",
                            destination_city: "تبریز",
                            departure_at: new Date(
                                now + 7 * 86400000
                            ).toISOString()
                        }
                    }
                ];
            } else {
                const result = await window.apiRequest(
                    "/api/me/requests",
                    { signal }
                );

                requests = extractCollection(result, "requests");
                requests = await attachTripDetails(requests, signal);
            }

            if (state.disposed || signal.aborted) {
                return;
            }

            state.requests = requests;
            renderRequestsList(state);

        } catch (error) {
            if (error.name === "AbortError" || state.disposed) {
                return;
            }

            state.list.replaceChildren(
                createErrorState(
                    error.message,
                    () => loadRequests(state)
                )
            );

            state.count.textContent = "نامشخص";

        } finally {
            if (!state.disposed && !signal.aborted) {
                state.refreshButton.disabled = false;
            }
        }
    }


    function renderRequests(container, context) {
        const state = {
            context,
            requests: [],
            filter: "all",
            query: "",
            disposed: false,
            controller: null,
            cancelingIds: new Set(),
            refreshButton: null,
            filterBar: null,
            list: null,
            count: null,
            notice: null
        };

        const page = createElement("section", "account-page requests-page");

        state.notice = createNotice();
        state.refreshButton = createRefreshButton(
            () => loadRequests(state)
        );

        page.append(
            createPageHeading(
                "پیگیری همراهی‌ها",
                "درخواست‌های من",
                "درخواست‌های ارسالی را پیگیری کن؛ بعد از پذیرش، هماهنگی و اطلاعات تماس از همین بخش در دسترس است.",
                state.refreshButton
            ),
            state.notice
        );

        const toolbar = createElement("div", "account-toolbar");

        function handleFilterChange(filter) {
            state.filter = filter;

            state.filterBar = createFilterBar(
                REQUEST_FILTERS,
                state.filter,
                "requestFilter",
                handleFilterChange
            );

            toolbar.replaceChild(
                state.filterBar,
                toolbar.firstElementChild
            );

            renderRequestsList(state);
        }

        state.filterBar = createFilterBar(
            REQUEST_FILTERS,
            state.filter,
            "requestFilter",
            handleFilterChange
        );

        const search = createSearchInput(
            "جست‌وجو بر اساس مقصد...",
            (value) => {
                state.query = value.trim().toLocaleLowerCase("fa-IR");
                renderRequestsList(state);
            }
        );

        const summary = createElement("div", "account-list-summary");

        summary.append(
            createElement("h2", "", "فهرست درخواست‌ها"),
            state.count = createElement(
                "span",
                "account-list-count",
                "در حال دریافت"
            )
        );

        state.list = createElement("div", "account-card-list");

        toolbar.append(state.filterBar, search.wrapper);
        page.append(toolbar, summary, state.list);
        container.replaceChildren(page);

        loadRequests(state);

        return () => {
            state.disposed = true;

            if (state.controller) {
                state.controller.abort();
            }
        };
    }


    return {
        renderTrips,
        renderRequests
    };
})();
