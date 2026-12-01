
"use strict";

window.lobbyView = (() => {
    const REFRESH_INTERVAL = 30000;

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


    function getRequestId(request) {
        return request?.id ?? request?.ID ?? null;
    }


    function getRequestStatus(request) {
        return String(request?.status || "").toLowerCase();
    }


    function getRequesterName(request) {
        return request?.requester?.name ||
            request?.user?.name ||
            request?.requester_name ||
            request?.Requester?.Name ||
            "دانشجوی متقاضی";
    }


    function getDestination(trip) {
        return trip?.destination_city ||
            trip?.destination_text ||
            "مقصد مشخص‌نشده";
    }


    function formatDate(value) {
        if (!value) {
            return "زمان مشخص نشده";
        }

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "زمان مشخص نشده";
        }

        return new Intl.DateTimeFormat("fa-IR", {
            dateStyle: "full",
            timeStyle: "short",
            timeZone: "Asia/Tehran"
        }).format(date);
    }


    function getCompatibilityScore(request) {
        const value =
            request?.compatibility?.score ??
            request?.compatibility_score ??
            request?.compatibilityScore;

        const score = Number(value);

        if (!Number.isFinite(score)) {
            return null;
        }

        return Math.max(0, Math.min(100, Math.round(score)));
    }


    function getRequestTimestamp(request) {
        const timestamp = new Date(
            request?.created_at || 0
        ).getTime();

        return Number.isNaN(timestamp) ? Infinity : timestamp;
    }


    // Keep accepted passengers in stable seat order
    function getSortedAccepted(requests) {
        return requests
            .filter((request) => getRequestStatus(request) === "accepted")
            .sort((first, second) => {
                const firstSeat = Number(
                    first.seat_number ??
                    first.metadata?.seat_number ??
                    0
                );

                const secondSeat = Number(
                    second.seat_number ??
                    second.metadata?.seat_number ??
                    0
                );

                if (
                    firstSeat > 0 &&
                    secondSeat > 0 &&
                    firstSeat !== secondSeat
                ) {
                    return firstSeat - secondSeat;
                }

                const firstDate = new Date(
                    first.decided_at ||
                    first.accepted_at ||
                    first.created_at ||
                    0
                ).getTime();

                const secondDate = new Date(
                    second.decided_at ||
                    second.accepted_at ||
                    second.created_at ||
                    0
                ).getTime();

                if (firstDate !== secondDate) {
                    return firstDate - secondDate;
                }

                return String(getRequestId(first)).localeCompare(
                    String(getRequestId(second))
                );
            });
    }


    // Order waiting requests by submission time
    function getSortedPending(requests) {
        return requests
            .filter((request) => getRequestStatus(request) === "pending")
            .sort((first, second) => {
                const timeDifference =
                    getRequestTimestamp(first) -
                    getRequestTimestamp(second);

                if (timeDifference !== 0) {
                    return timeDifference;
                }

                return String(getRequestId(first)).localeCompare(
                    String(getRequestId(second))
                );
            });
    }


    function getPreviewData(tripId, context) {
        let trip = null;

        try {
            const saved = sessionStorage.getItem(
                `payesafar-preview-trip-${tripId}`
            );

            trip = saved ? JSON.parse(saved) : null;

        } catch {
            trip = null;
        }

        if (!trip) {
            const now = Date.now();

            trip = {
                id: tripId,
                owner_id: context.currentUser?.id,
                owner: {
                    id: context.currentUser?.id,
                    name: context.currentUser?.name || "دانشجو"
                },
                type: "inter_city",
                role: "driver",
                destination_city: "اصفهان",
                departure_at: new Date(
                    now + 2 * 24 * 60 * 60 * 1000
                ).toISOString(),
                max_companions: 4,
                status: "active",
                notes: "سفر نمونه برای بررسی فضای مدیریت لابی."
            };
        }

        const storedRequestsKey =
            `payesafar-preview-requests-${tripId}`;

        let requests = [];

        try {
            const savedRequests = sessionStorage.getItem(
                storedRequestsKey
            );

            requests = savedRequests
                ? JSON.parse(savedRequests)
                : [];

        } catch {
            requests = [];
        }

        if (!requests.length) {
            const now = Date.now();

            requests = [
                {
                    id: `${tripId}-request-1`,
                    trip_id: tripId,
                    status: "pending",
                    created_at: new Date(
                        now - 30 * 60 * 1000
                    ).toISOString(),
                    requester: {
                        id: "preview-student-01",
                        name: "دانشجوی متقاضی اول"
                    },
                    compatibility: {
                        score: 85,
                        reasons: [
                            "ترجیحات موسیقی مشابه",
                            "تمایل مشابه به گفت‌وگو"
                        ]
                    }
                },
                {
                    id: `${tripId}-request-2`,
                    trip_id: tripId,
                    status: "pending",
                    created_at: new Date(
                        now - 15 * 60 * 1000
                    ).toISOString(),
                    requester: {
                        id: "preview-student-02",
                        name: "دانشجوی متقاضی دوم"
                    },
                    compatibility: {
                        score: 72,
                        reasons: [
                            "سبک سفر نزدیک به ترجیحات شما"
                        ]
                    }
                }
            ];

            try {
                sessionStorage.setItem(
                    storedRequestsKey,
                    JSON.stringify(requests)
                );
            } catch {
                // Keep local state available for the current view.
            }
        }

        return { trip, requests };
    }


    function showNotice(state, message, type = "success") {
        if (!state.notice) {
            return;
        }

        state.notice.hidden = false;
        state.notice.className = `lobby-notice is-${type}`;
        state.notice.textContent = message;
    }


    function showError(container, message, onRetry) {
        container.replaceChildren();

        const panel = createElement("section", "lobby-error");

        panel.append(
            createElement(
                "h1",
                "",
                "اطلاعات لابی دریافت نشد."
            ),
            createElement("p", "", message)
        );

        const retry = createElement(
            "button",
            "button button-primary",
            "تلاش دوباره"
        );

        retry.type = "button";
        retry.addEventListener("click", onRetry);

        panel.append(retry);
        container.append(panel);
    }


    function createBackLink() {
        const link = createElement(
            "a",
            "lobby-back-link",
            "بازگشت به فضای شخصی"
        );

        link.href = "#/my-trips";

        return link;
    }


    function createCapacityIndicator(acceptedCount, capacity) {
        const wrapper = createElement(
            "section",
            "lobby-capacity"
        );

        const remaining = Math.max(
            0,
            capacity - acceptedCount
        );

        const percentage = capacity > 0
            ? Math.min(100, acceptedCount / capacity * 100)
            : 0;

        const header = createElement(
            "div",
            "lobby-capacity-heading"
        );

        const headingText = createElement("div");

        headingText.append(
            createElement("span", "", "وضعیت همراهان"),
            createElement("strong", "", "ظرفیت لابی")
        );

        const counter = createElement(
            "strong",
            "lobby-capacity-counter",
            `${acceptedCount.toLocaleString("fa-IR")} از ${capacity.toLocaleString("fa-IR")}`
        );

        header.append(headingText, counter);

        const track = createElement(
            "div",
            "lobby-capacity-track"
        );

        const fill = createElement(
            "span",
            "lobby-capacity-fill"
        );

        fill.style.width = `${percentage}%`;

        track.append(fill);

        const footer = createElement(
            "div",
            "lobby-capacity-footer"
        );

        footer.append(
            createElement(
                "span",
                "",
                `${remaining.toLocaleString("fa-IR")} جایگاه خالی`
            ),
            createElement(
                "span",
                "",
                remaining === 0
                    ? "ظرفیت تکمیل شده"
                    : "آماده پذیرش همراه"
            )
        );

        wrapper.append(header, track, footer);

        return wrapper;
    }


    function createQueuePolicy(pendingCount, remainingCapacity) {
        const policy = createElement(
            "aside",
            "lobby-queue-policy"
        );

        const icon = createElement(
            "span",
            "lobby-queue-policy-icon",
            "↳"
        );

        const content = createElement(
            "div",
            "lobby-queue-policy-content"
        );

        const title = createElement(
            "strong",
            "",
            "سیاست صف جایگزینی"
        );

        let message;

        if (pendingCount === 0) {
            message =
                "در حال حاضر درخواست منتظری وجود ندارد. درخواست‌های جدید پس از ثبت، بر اساس زمان ارسال در صف قرار می‌گیرند.";

        } else if (remainingCapacity === 0) {
            message =
                "ظرفیت لابی تکمیل است. اگر یکی از همراهان پذیرفته‌شده انصراف دهد، قدیمی‌ترین درخواست معتبر به‌صورت خودکار جایگزین او می‌شود.";

        } else {
            message =
                "درخواست‌ها بر اساس زمان ثبت مرتب شده‌اند. اگر ظرفیت تکمیل باشد و یکی از همراهان انصراف دهد، اولین درخواست معتبر صف به‌صورت خودکار پذیرفته می‌شود.";
        }

        const description = createElement(
            "p",
            "",
            message
        );

        const count = createElement(
            "span",
            "lobby-queue-policy-count",
            `${pendingCount.toLocaleString("fa-IR")} درخواست در صف انتظار`
        );

        content.append(title, description, count);
        policy.append(icon, content);

        return policy;
    }


    // Keep passenger positions stable when the server provides seat numbers
    function buildSeatAssignments(capacity, acceptedRequests) {
        const seats = Array(capacity).fill(null);
        const unassigned = [];

        acceptedRequests.forEach((request) => {
            const seatNumber = Number(
                request.seat_number ??
                request.metadata?.seat_number ??
                0
            );

            if (
                Number.isInteger(seatNumber) &&
                seatNumber >= 1 &&
                seatNumber <= capacity &&
                !seats[seatNumber - 1]
            ) {
                seats[seatNumber - 1] = request;
            } else {
                unassigned.push(request);
            }
        });

        unassigned.forEach((request) => {
            const availableIndex = seats.findIndex(
                (seat) => seat === null
            );

            if (availableIndex !== -1) {
                seats[availableIndex] = request;
            }
        });

        return seats;
    }


    function createLobbySlot(index, request = null) {
        const slot = createElement(
            "div",
            `lobby-slot${request ? " is-occupied" : " is-empty"}`
        );

        const icon = createElement(
            "span",
            "lobby-slot-icon",
            request ? "✓" : "+"
        );

        const slotNumber = createElement(
            "span",
            "lobby-slot-number",
            `جایگاه ${index.toLocaleString("fa-IR")}`
        );

        const name = createElement(
            "strong",
            "lobby-slot-name",
            request
                ? getRequesterName(request)
                : "در انتظار همراه"
        );

        const status = createElement(
            "span",
            "lobby-slot-status",
            request
                ? "تأیید شده"
                : "جایگاه خالی"
        );

        slot.append(icon, slotNumber, name, status);

        return slot;
    }


    function renderSeats(container, capacity, acceptedRequests) {
        container.replaceChildren();

        const section = createElement(
            "section",
            "lobby-seats-section"
        );

        const heading = createElement(
            "div",
            "lobby-section-heading"
        );

        heading.append(
            createElement(
                "h2",
                "",
                "جایگاه‌های همراهان"
            ),
            createElement(
                "span",
                "",
                "هر جایگاه پس از تأیید درخواست اشغال می‌شود."
            )
        );

        const grid = createElement(
            "div",
            "lobby-seats-grid"
        );

        const slotsToDisplay = Math.min(capacity, 20);

        const assignments = buildSeatAssignments(
            slotsToDisplay,
            acceptedRequests
        );

        for (let index = 0; index < slotsToDisplay; index += 1) {
            grid.append(
                createLobbySlot(
                    index + 1,
                    assignments[index]
                )
            );
        }

        section.append(heading, grid);

        if (capacity > slotsToDisplay) {
            section.append(
                createElement(
                    "p",
                    "lobby-capacity-warning",
                    "تعداد ظرفیت از حد نمایش این صفحه بیشتر است."
                )
            );
        }

        if (acceptedRequests.length > capacity) {
            section.append(
                createElement(
                    "p",
                    "lobby-capacity-warning",
                    "تعداد افراد پذیرفته‌شده از ظرفیت تعریف‌شده بیشتر است؛ وضعیت سفر باید توسط سرور بررسی شود."
                )
            );
        }

        container.append(section);
    }


    function createCompatibilitySummary(request) {
        const score = getCompatibilityScore(request);

        const summary = createElement(
            "div",
            "lobby-request-compatibility"
        );

        if (score === null) {
            summary.textContent =
                "اطلاعات سازگاری در دسترس نیست.";

            return summary;
        }

        summary.append(
            createElement(
                "strong",
                "",
                `${score.toLocaleString("fa-IR")}٪`
            ),
            createElement(
                "span",
                "",
                "سازگاری روحیات"
            )
        );

        return summary;
    }


    function createRequestCard(
        request,
        state,
        remainingCapacity,
        queuePosition
    ) {
        const card = createElement(
            "article",
            "lobby-request-card"
        );

        card.dataset.requestId = String(getRequestId(request) || "");

        const requester = createElement(
            "div",
            "lobby-request-person"
        );

        const avatar = createElement(
            "span",
            "lobby-request-avatar",
            Array.from(getRequesterName(request))[0] || "د"
        );

        const information = createElement(
            "div",
            "lobby-request-person-info"
        );

        information.append(
            createElement(
                "strong",
                "",
                getRequesterName(request)
            ),
            createElement(
                "span",
                "",
                "درخواست پیوستن به سفر"
            ),
            createElement(
                "span",
                "lobby-queue-position",
                `اولویت ${queuePosition.toLocaleString("fa-IR")} در صف`
            )
        );

        requester.append(avatar, information);

        const compatibility = createCompatibilitySummary(request);

        const reasons = Array.isArray(request.compatibility?.reasons)
            ? request.compatibility.reasons
            : [];

        const reasonList = createElement(
            "ul",
            "lobby-request-reasons"
        );

        reasons.slice(0, 2).forEach((reason) => {
            const message = typeof reason === "string"
                ? reason
                : reason?.text || reason?.message;

            if (message) {
                reasonList.append(
                    createElement("li", "", message)
                );
            }
        });

        const actions = createElement(
            "div",
            "lobby-request-actions"
        );

        const accept = createElement(
            "button",
            "lobby-accept-button",
            "پذیرفتن"
        );

        accept.type = "button";
        accept.disabled = remainingCapacity <= 0;

        const reject = createElement(
            "button",
            "lobby-reject-button",
            "رد درخواست"
        );

        reject.type = "button";

        accept.addEventListener("click", () => {
            decideRequest(
                request,
                "accept",
                accept,
                state
            );
        });

        reject.addEventListener("click", () => {
            decideRequest(
                request,
                "reject",
                reject,
                state
            );
        });

        if (remainingCapacity <= 0) {
            card.append(
                createElement(
                    "p",
                    "lobby-request-warning",
                    "ظرفیت سفر تکمیل شده است."
                )
            );
        }

        actions.append(accept, reject);

        card.append(
            requester,
            compatibility,
            reasonList,
            actions
        );

        return card;
    }


    function renderPendingRequests(
        container,
        pendingRequests,
        state,
        remainingCapacity
    ) {
        container.replaceChildren();

        const section = createElement(
            "section",
            "lobby-pending-section"
        );

        const heading = createElement(
            "div",
            "lobby-section-heading"
        );

        heading.append(
            createElement("h2", "", "درخواست‌های ورودی"),
            createElement(
                "span",
                "lobby-pending-count",
                `${pendingRequests.length.toLocaleString("fa-IR")} درخواست`
            )
        );

        const list = createElement(
            "div",
            "lobby-pending-list"
        );

        if (!pendingRequests.length) {
            const empty = createElement(
                "div",
                "lobby-empty-state"
            );

            empty.append(
                createElement(
                    "strong",
                    "",
                    "در حال حاضر درخواست جدیدی نداری."
                ),
                createElement(
                    "p",
                    "",
                    "به محض ارسال درخواست توسط یک دانشجو، اینجا نمایش داده می‌شود."
                )
            );

            list.append(empty);

        } else {
            pendingRequests.forEach((request, index) => {
                list.append(
                    createRequestCard(
                        request,
                        state,
                        remainingCapacity,
                        index + 1
                    )
                );
            });
        }

        section.append(heading, list);
        container.append(section);
    }


    function renderLobby(container, state) {
        const { trip, requests } = state;

        container.replaceChildren();

        const acceptedRequests = getSortedAccepted(requests);
        const pendingRequests = getSortedPending(requests);

        const capacity = Math.max(
            0,
            Number(trip.max_companions) || 0
        );

        const remainingCapacity = Math.max(
            0,
            capacity - acceptedRequests.length
        );

        const page = createElement(
            "section",
            "trip-lobby-page"
        );

        const heading = createElement(
            "div",
            "lobby-heading"
        );

        const intro = createElement("div");

        intro.append(
            createElement(
                "span",
                "lobby-kicker",
                "فضای اختصاصی سفر"
            ),
            createElement(
                "h1",
                "",
                `لابی سفر به ${getDestination(trip)}`
            ),
            createElement(
                "p",
                "",
                "اینجا می‌توانی همراهان سفرت را مدیریت کنی و ظرفیت باقی‌مانده را ببینی."
            )
        );

        const refreshButton = createElement(
            "button",
            "lobby-refresh-button",
            "به‌روزرسانی"
        );

        refreshButton.type = "button";

        refreshButton.addEventListener("click", () => {
            loadLobby(state);
        });

        heading.append(intro, refreshButton);

        const routeSummary = createElement(
            "section",
            "lobby-route-summary"
        );

        const summaryMain = createElement(
            "div",
            "lobby-route-main"
        );

        summaryMain.append(
            createElement(
                "span",
                "lobby-route-type",
                trip.type === "inter_city"
                    ? "بین‌شهری"
                    : "درون‌شهری"
            ),
            createElement(
                "h2",
                "",
                getDestination(trip)
            ),
            createElement(
                "span",
                "",
                "مبدأ: دانشگاه"
            )
        );

        const summaryMeta = createElement(
            "div",
            "lobby-route-meta"
        );

        const departure = createElement(
            "div",
            "lobby-route-meta-item"
        );

        departure.append(
            createElement("span", "", "زمان حرکت"),
            createElement(
                "strong",
                "",
                formatDate(trip.departure_at)
            )
        );

        const role = createElement(
            "div",
            "lobby-route-meta-item"
        );

        role.append(
            createElement("span", "", "نقش ثبت‌کننده"),
            createElement(
                "strong",
                "",
                trip.role === "driver"
                    ? "راننده"
                    : "مسافر"
            )
        );

        summaryMeta.append(departure, role);
        routeSummary.append(summaryMain, summaryMeta);

        state.notice = createElement("div", "lobby-notice");
        state.notice.hidden = true;

        const capacityIndicator = createCapacityIndicator(
            acceptedRequests.length,
            capacity
        );

        const queuePolicy = createQueuePolicy(
            pendingRequests.length,
            remainingCapacity
        );

        const seatsContainer = createElement(
            "div",
            "lobby-seats-container"
        );

        renderSeats(
            seatsContainer,
            capacity,
            acceptedRequests
        );

        const requestsContainer = createElement(
            "div",
            "lobby-requests-container"
        );

        renderPendingRequests(
            requestsContainer,
            pendingRequests,
            state,
            remainingCapacity
        );

        const footer = createElement(
            "div",
            "lobby-page-footer"
        );

        footer.append(createBackLink());

        page.append(
            heading,
            routeSummary,
            state.notice,
            capacityIndicator,
            queuePolicy,
            seatsContainer,
            requestsContainer,
            footer
        );

        container.append(page);
    }


    function savePreviewRequests(state) {
        if (!state.context.isLocalPreview) {
            return;
        }

        try {
            sessionStorage.setItem(
                `payesafar-preview-requests-${state.tripId}`,
                JSON.stringify(state.requests)
            );
        } catch {
            // Keep the current in-memory state.
        }
    }


    function isAutomaticAcceptance(request) {
        return (
            request?.auto_accepted === true ||
            request?.metadata?.auto_accepted === true ||
            request?.decision_source === "auto" ||
            request?.accepted_by === "system"
        );
    }


    // Load the trip and incoming requests
    async function loadLobby(state) {
        if (state.disposed || state.loading) {
            return;
        }

        state.loading = true;

        const previousStatuses = new Map(
            state.requests.map((request) => [
                String(getRequestId(request)),
                getRequestStatus(request)
            ])
        );

        state.container.replaceChildren(
            createElement(
                "div",
                "lobby-loading",
                "در حال آماده‌سازی لابی سفر..."
            )
        );

        let automaticReplacements = [];

        try {
            if (state.context.isLocalPreview) {
                const preview = getPreviewData(
                    state.tripId,
                    state.context
                );

                state.trip = preview.trip;
                state.requests = preview.requests;

                if (state.createdPreviewTrip) {
                    state.trip = state.createdPreviewTrip;
                }

            } else {
                const results = await Promise.all([
                    window.apiRequest(
                        `/api/trips/${encodeURIComponent(state.tripId)}`
                    ),

                    window.apiRequest(
                        `/api/trips/${encodeURIComponent(state.tripId)}/requests`
                    )
                ]);

                if (state.disposed) {
                    return;
                }

                state.trip = results[0]?.trip || results[0];

                state.requests = extractCollection(
                    results[1],
                    "requests"
                );
            }

            const ownerId = String(
                state.trip?.owner_id ??
                state.trip?.owner?.id ??
                state.trip?.Owner?.ID ??
                ""
            );

            const currentUserId = String(
                state.context.currentUser?.id ?? ""
            );

            if (
                ownerId &&
                currentUserId &&
                ownerId !== currentUserId
            ) {
                throw new Error(
                    "فقط ثبت‌کننده این سفر اجازه مدیریت لابی را دارد."
                );
            }

            automaticReplacements = state.requests.filter((request) => {
                const requestId = String(getRequestId(request));
                const previousStatus = previousStatuses.get(requestId);

                return (
                    previousStatus === "pending" &&
                    getRequestStatus(request) === "accepted" &&
                    isAutomaticAcceptance(request)
                );
            });

            renderLobby(state.container, state);

            if (automaticReplacements.length) {
                const names = automaticReplacements
                    .map(getRequesterName)
                    .join("، ");

                showNotice(
                    state,
                    `با آزاد شدن جایگاه، درخواست ${names} به‌صورت خودکار پذیرفته شد و لابی به‌روزرسانی شد.`,
                    "success"
                );
            }

        } catch (error) {
            if (!state.disposed) {
                showError(
                    state.container,
                    error.message || "دریافت اطلاعات لابی ناموفق بود.",
                    () => loadLobby(state)
                );
            }

        } finally {
            state.loading = false;
        }
    }


    // Accept or reject a pending request
    async function decideRequest(
        request,
        decision,
        button,
        state
    ) {
        const requestId = getRequestId(request);

        if (!requestId || state.disposed) {
            return;
        }

        if (getRequestStatus(request) !== "pending") {
            return;
        }

        if (
            state.decidingRequestIds.has(String(requestId))
        ) {
            return;
        }

        const acceptedCount = state.requests.filter((item) => {
            return getRequestStatus(item) === "accepted";
        }).length;

        const capacity = Number(state.trip.max_companions) || 0;

        if (
            decision === "accept" &&
            acceptedCount >= capacity
        ) {
            showNotice(
                state,
                "ظرفیت سفر تکمیل شده است و امکان پذیرش همراه جدید وجود ندارد.",
                "warning"
            );

            return;
        }

        if (
            decision === "reject" &&
            !window.confirm(
                "آیا از رد این درخواست اطمینان داری؟"
            )
        ) {
            return;
        }

        state.decidingRequestIds.add(String(requestId));

        const previousLabel = button.textContent;

        button.disabled = true;
        button.textContent = "در حال ثبت...";

        try {
            if (state.context.isLocalPreview) {
                request.status = decision === "accept"
                    ? "accepted"
                    : "rejected";

                request.decision_source = "manual";
                request.decided_at = new Date().toISOString();

                savePreviewRequests(state);

            } else {
                await window.apiRequest(
                    `/api/requests/${encodeURIComponent(requestId)}/${decision}`,
                    {
                        method: "POST",
                        body: {}
                    }
                );
            }

            if (state.disposed) {
                return;
            }

            showNotice(
                state,
                decision === "accept"
                    ? "درخواست با موفقیت پذیرفته شد. جایگاه همراه به‌روزرسانی شد."
                    : "درخواست با موفقیت رد شد.",
                "success"
            );

            await loadLobby(state);

            if (decision === "accept") {
                showNotice(
                    state,
                    "پذیرش ثبت شد. اعلان تأیید و مشخصات سفر برای متقاضی ارسال می‌شود.",
                    "success"
                );
            }

        } catch (error) {
            if (state.disposed) {
                return;
            }

            button.disabled = false;
            button.textContent = previousLabel;

            showNotice(
                state,
                error.message || "ثبت تصمیم انجام نشد.",
                "error"
            );

        } finally {
            state.decidingRequestIds.delete(String(requestId));
        }
    }


    function startLobbyPolling(state) {
        if (
            state.context.isLocalPreview ||
            state.pollTimer
        ) {
            return;
        }

        state.pollTimer = window.setInterval(() => {
            if (
                !state.disposed &&
                !state.loading &&
                document.visibilityState === "visible"
            ) {
                loadLobby(state);
            }
        }, REFRESH_INTERVAL);

        state.visibilityHandler = () => {
            if (
                document.visibilityState === "visible" &&
                !state.loading &&
                !state.disposed
            ) {
                loadLobby(state);
            }
        };

        document.addEventListener(
            "visibilitychange",
            state.visibilityHandler
        );
    }


    function render(container, tripId, context) {
        container.replaceChildren();

        if (!tripId) {
            showError(
                container,
                "شناسه سفر معتبر نیست.",
                () => {
                    location.hash = "#/my-trips";
                }
            );

            return () => {};
        }

        const state = {
            container,
            tripId: String(tripId),
            context,

            trip: null,
            requests: [],

            loading: false,
            disposed: false,

            pollTimer: null,
            visibilityHandler: null,

            decidingRequestIds: new Set(),

            createdPreviewTrip: null,
            notice: null
        };

        if (context.isLocalPreview) {
            try {
                const saved = sessionStorage.getItem(
                    `payesafar-preview-trip-${state.tripId}`
                );

                state.createdPreviewTrip = saved
                    ? JSON.parse(saved)
                    : null;

            } catch {
                state.createdPreviewTrip = null;
            }
        }

        loadLobby(state);
        startLobbyPolling(state);

        return () => {
            state.disposed = true;

            if (state.pollTimer) {
                window.clearInterval(state.pollTimer);
            }

            if (state.visibilityHandler) {
                document.removeEventListener(
                    "visibilitychange",
                    state.visibilityHandler
                );
            }
        };
    }


    return { render };

})();
