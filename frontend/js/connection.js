
"use strict";

window.connectionView = (() => {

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
        return String(request?.id ?? request?.ID ?? "");
    }


    function getTripId(request) {
        return request?.trip_id ??
            request?.trip?.id ??
            request?.Trip?.ID ??
            null;
    }


    function formatDate(value) {
        if (!value) {
            return "زمان ثبت نشده";
        }

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "زمان ثبت نشده";
        }

        return new Intl.DateTimeFormat("fa-IR", {
            dateStyle: "full",
            timeStyle: "short",
            timeZone: "Asia/Tehran"
        }).format(date);
    }


    function createInformationRow(label, value) {
        const item = createElement(
            "div",
            "connection-detail-row"
        );

        item.append(
            createElement("span", "", label),
            createElement("strong", "", value || "نامشخص")
        );

        return item;
    }


    function showMessage(container, title, message) {
        container.replaceChildren();

        const panel = createElement(
            "section",
            "connection-message"
        );

        panel.append(
            createElement("h1", "", title),
            createElement("p", "", message)
        );

        const back = createElement(
            "a",
            "button button-outline",
            "بازگشت به سفرها"
        );

        back.href = "#/discover";

        panel.append(back);
        container.append(panel);
    }


    function renderConnection(container, request, trip, contact, state) {
        container.replaceChildren();

        const page = createElement(
            "section",
            "connection-page"
        );

        const header = createElement(
            "div",
            "connection-heading"
        );

        const back = createElement(
            "a",
            "connection-back",
            "بازگشت به سفرها"
        );

        back.href = "#/discover";

        header.append(
            back,
            createElement(
                "span",
                "connection-kicker",
                "درخواست پذیرفته شده است"
            )
        );

        const destinationName =
            trip.destination_city ||
            trip.destination_text ||
            "مقصد سفر";

        const title = createElement(
            "h1",
            "connection-title",
            "هماهنگی سفر"
        );

        const description = createElement(
            "p",
            "connection-description",
            "درخواست هم‌سفری تو پذیرفته شده است. می‌توانی برای هماهنگی مسیر با همراهت ارتباط بگیری."
        );


        // Display the accepted trip information
        const routePanel = createElement(
            "section",
            "connection-route-panel"
        );

        routePanel.append(
            createElement(
                "span",
                "connection-section-label",
                "جزئیات مسیر"
            ),
            createElement(
                "h2",
                "connection-destination",
                destinationName
            )
        );

        const route = createElement(
            "div",
            "connection-route"
        );

        const origin = createElement(
            "div",
            "connection-route-point"
        );

        origin.append(
            createElement(
                "span",
                "connection-point-marker"
            ),
            createElement("strong", "", "دانشگاه"),
            createElement("small", "", "مبدأ")
        );

        const destination = createElement(
            "div",
            "connection-route-point"
        );

        destination.append(
            createElement(
                "span",
                "connection-point-marker is-destination"
            ),
            createElement("strong", "", destinationName),
            createElement("small", "", "مقصد سفر")
        );

        route.append(origin, destination);


        const tripInformation = createElement(
            "div",
            "connection-trip-information"
        );

        tripInformation.append(
            createInformationRow(
                "تاریخ و زمان حرکت",
                formatDate(trip.departure_at)
            ),
            createInformationRow(
                "نوع سفر",
                trip.type === "inter_city"
                    ? "بین‌شهری"
                    : "درون‌شهری"
            ),
            createInformationRow(
                "نقش ثبت‌کننده",
                trip.role === "driver"
                    ? "راننده"
                    : "مسافر"
            )
        );

        routePanel.append(route, tripInformation);


        // Contact is displayed only after server-confirmed acceptance
        const contactPanel = createElement(
            "section",
            "connection-contact-panel"
        );

        contactPanel.append(
            createElement(
                "span",
                "connection-section-label",
                "راه ارتباطی همراه سفر"
            ),
            createElement(
                "h2",
                "",
                "اکنون می‌توانید هماهنگ شوید."
            )
        );

        const contactDescription = state.context.isLocalPreview
            ? "شماره تماس در این محیط محلی نمایش داده نمی‌شود."
            : "اطلاعات زیر فقط برای هماهنگی همین سفر نمایش داده می‌شود.";

        contactPanel.append(
            createElement("p", "", contactDescription)
        );

        const contactInformation = createElement(
            "div",
            "contact-information"
        );

        const nameRow = createElement("div", "contact-row");

        nameRow.append(
            createElement(
                "span",
                "contact-label",
                "نام و نام خانوادگی"
            ),
            createElement(
                "strong",
                "contact-value",
                contact.name
            )
        );

        const phoneRow = createElement("div", "contact-row");

        phoneRow.append(
            createElement(
                "span",
                "contact-label",
                "شماره تلفن همراه"
            )
        );

        if (state.context.isLocalPreview) {
            phoneRow.append(
                createElement(
                    "strong",
                    "contact-value",
                    "در محیط محلی قابل نمایش نیست"
                )
            );

        } else {
            const phoneLink = createElement(
                "a",
                "contact-phone",
                contact.phone
            );

            phoneLink.href = `tel:${contact.phone}`;
            phoneRow.append(phoneLink);
        }

        contactInformation.append(nameRow, phoneRow);
        contactPanel.append(contactInformation);


        // Provide an option to withdraw after acceptance
        const cancellationArea = createElement(
            "div",
            "connection-cancellation"
        );

        cancellationArea.append(
            createElement(
                "p",
                "",
                "برنامه‌ات تغییر کرده؟ می‌توانی از این هم‌سفری انصراف بدهی."
            )
        );

        const cancelButton = createElement(
            "button",
            "connection-cancel-button",
            "انصراف از هم‌سفری"
        );

        cancelButton.type = "button";

        cancelButton.addEventListener("click", () => {
            cancelAcceptedRequest(
                request,
                cancelButton,
                container,
                state
            );
        });

        cancellationArea.append(cancelButton);

        contactPanel.append(
            createElement(
                "p",
                "connection-privacy-note",
                "از اطلاعات تماس فقط برای هماهنگی همین سفر استفاده کن و به حریم خصوصی همراهت احترام بگذار."
            ),
            cancellationArea
        );

        page.append(
            header,
            title,
            description,
            routePanel,
            contactPanel
        );

        container.append(page);
    }


    // Withdraw an accepted request
    async function cancelAcceptedRequest(
        request,
        button,
        container,
        state
    ) {
        if (state.disposed || state.canceling) {
            return;
        }

        const requestId = getRequestId(request);

        if (!requestId) {
            return;
        }

        const confirmed = window.confirm(
            "در صورت انصراف، جایگاهت در لابی آزاد می‌شود و راه ارتباطی این سفر دیگر در دسترس نخواهد بود. آیا مطمئنی؟"
        );

        if (!confirmed) {
            return;
        }

        state.canceling = true;

        button.disabled = true;
        button.textContent = "در حال ثبت انصراف...";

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

            container.replaceChildren();

            const confirmation = createElement(
                "section",
                "connection-message connection-cancelled"
            );

            confirmation.append(
                createElement(
                    "span",
                    "connection-kicker",
                    "انصراف ثبت شد"
                ),
                createElement(
                    "h1",
                    "",
                    "از این هم‌سفری انصراف دادی."
                ),
                createElement(
                    "p",
                    "",
                    "درخواست تو لغو شد. جایگاه مربوط به این سفر آزاد شده و اطلاعات تماس آن دیگر نمایش داده نمی‌شود."
                )
            );

            const back = createElement(
                "a",
                "button button-primary",
                "بازگشت به پیدا کردن سفر"
            );

            back.href = "#/discover";

            confirmation.append(back);
            container.append(confirmation);

        } catch (error) {
            state.canceling = false;

            button.disabled = false;
            button.textContent = "انصراف از هم‌سفری";

            const message = createElement(
                "p",
                "connection-cancel-error",
                error.message || "ثبت انصراف انجام نشد. دوباره تلاش کن."
            );

            button.parentElement.append(message);
        }
    }


    async function initialize(container, requestId, context, state) {
        container.replaceChildren();

        if (!requestId) {
            showMessage(
                container,
                "شناسه درخواست معتبر نیست",
                "برای مشاهده اطلاعات تماس، از فهرست درخواست‌های خودت وارد شو."
            );

            return;
        }

        // Use local sample information without exposing real contact details
        if (context.isLocalPreview) {
            const now = Date.now();

            const request = {
                id: requestId,
                trip_id: "preview-trip-03",
                status: "accepted"
            };

            const trip = {
                id: "preview-trip-03",
                type: "inter_city",
                role: "passenger",
                destination_city: "شیراز",
                departure_at: new Date(
                    now + 4 * 24 * 60 * 60 * 1000
                ).toISOString()
            };

            const contact = {
                name: "دانشجوی همراه",
                phone: ""
            };

            renderConnection(
                container,
                request,
                trip,
                contact,
                state
            );

            return;
        }

        container.append(
            createElement(
                "div",
                "discover-loading",
                "در حال بررسی وضعیت درخواست..."
            )
        );

        try {
            const requestsResult = await window.apiRequest(
                "/api/me/requests"
            );

            if (state.disposed) {
                return;
            }

            const requests = extractCollection(
                requestsResult,
                "requests"
            );

            const request = requests.find((item) => {
                return getRequestId(item) === String(requestId);
            });

            if (!request) {
                throw new Error(
                    "این درخواست در فهرست درخواست‌های حساب کاربری تو وجود ندارد."
                );
            }

            if (request.status !== "accepted") {
                throw new Error(
                    "اطلاعات تماس فقط پس از پذیرش درخواست قابل مشاهده است."
                );
            }

            const tripId = getTripId(request);

            if (!tripId) {
                throw new Error(
                    "اطلاعات سفر مربوط به این درخواست در دسترس نیست."
                );
            }

            container.replaceChildren(
                createElement(
                    "div",
                    "discover-loading",
                    "در حال دریافت اطلاعات سفر و راه ارتباطی..."
                )
            );

            const [tripResult, contactResult] = await Promise.all([
                window.apiRequest(
                    `/api/trips/${encodeURIComponent(tripId)}`
                ),

                window.apiRequest(
                    `/api/requests/${encodeURIComponent(requestId)}/contact`
                )
            ]);

            if (state.disposed) {
                return;
            }

            const trip = tripResult?.trip || tripResult;
            const contact = contactResult?.contact || contactResult;

            if (!contact?.phone || !contact?.name) {
                throw new Error(
                    "اطلاعات تماس به شکل معتبر دریافت نشد."
                );
            }

            renderConnection(
                container,
                request,
                trip,
                contact,
                state
            );

        } catch (error) {
            if (state.disposed) {
                return;
            }

            showMessage(
                container,
                "اطلاعات هماهنگی در دسترس نیست",
                error.message || "امکان دریافت اطلاعات سفر وجود ندارد."
            );
        }
    }


    function render(container, requestId, context) {
        const state = {
            context,
            disposed: false,
            canceling: false
        };

        initialize(container, requestId, context, state);

        return () => {
            state.disposed = true;
            container.replaceChildren();
        };
    }


    return { render };

})();
