
"use strict";

window.connectionView = (() => {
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


    function getRequestId(request) {
        return String(request?.id ?? request?.ID ?? "");
    }


    function getTripId(request) {
        return request?.trip_id ??
            request?.trip?.id ??
            request?.Trip?.ID ??
            null;
    }


    function showMessage(container, title, message) {
        container.replaceChildren();

        const panel = createElement("section", "connection-message");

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


    function createInformationRow(label, value) {
        const item = createElement("div", "connection-detail-row");

        item.append(
            createElement("span", "", label),
            createElement("strong", "", value || "نامشخص")
        );

        return item;
    }


    function renderConnection(container, trip, contact) {
        container.replaceChildren();

        const page = createElement("section", "connection-page");
        const header = createElement("div", "connection-heading");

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

        const title = createElement(
            "h1",
            "connection-title",
            "هماهنگی سفر"
        );

        const description = createElement(
            "p",
            "connection-description",
            "درخواست هم‌سفری تو پذیرفته شده است. اکنون می‌توانی برای هماهنگی مسیر با همراهت ارتباط بگیری."
        );

        const routePanel = createElement(
            "section",
            "connection-route-panel"
        );

        const destinationName =
            trip.destination_city ||
            trip.destination_text ||
            "مقصد سفر";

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

        const route = createElement("div", "connection-route");

        const origin = createElement(
            "div",
            "connection-route-point"
        );

        origin.append(
            createElement("span", "connection-point-marker"),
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
        routePanel.append(route);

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
                trip.type === "inter_city" ? "بین‌شهری" : "درون‌شهری"
            ),
            createInformationRow(
                "نقش ثبت‌کننده",
                trip.role === "driver" ? "راننده" : "مسافر"
            )
        );

        routePanel.append(tripInformation);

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
            ),
            createElement(
                "p",
                "",
                "اطلاعات زیر فقط برای هماهنگی همین سفر نمایش داده می‌شود."
            )
        );

        const contactInformation = createElement(
            "div",
            "contact-information"
        );

        const nameRow = createElement("div", "contact-row");

        nameRow.append(
            createElement("span", "contact-label", "نام و نام خانوادگی"),
            createElement(
                "strong",
                "contact-value",
                contact.name
            )
        );

        const phoneRow = createElement("div", "contact-row");

        phoneRow.append(
            createElement("span", "contact-label", "شماره تلفن همراه")
        );

        const phoneLink = createElement(
            "a",
            "contact-phone",
            contact.phone
        );

        phoneLink.href = `tel:${contact.phone}`;

        phoneRow.append(phoneLink);
        contactInformation.append(nameRow, phoneRow);

        contactPanel.append(
            contactInformation,
            createElement(
                "p",
                "connection-privacy-note",
                "از اطلاعات تماس فقط برای هماهنگی همین سفر استفاده کن و به حریم خصوصی همراهت احترام بگذار."
            )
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


    async function initialize(container, requestId, context) {
        container.replaceChildren();

        if (!requestId) {
            showMessage(
                container,
                "شناسه درخواست معتبر نیست",
                "برای مشاهده اطلاعات تماس، از فهرست درخواست‌های خودت وارد شو."
            );

            return;
        }

        if (context.isLocalPreview) {
            showMessage(
                container,
                "درخواست پذیرفته شده است",
                "ساختار صفحه هماهنگی آماده است. در حالت مشاهده محلی، اطلاعات تماس واقعی دریافت نمی‌شود."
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
                    "اطلاعات تماس فقط بعد از پذیرش درخواست قابل مشاهده است."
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

            const trip = tripResult?.trip || tripResult;
            const contact = contactResult?.contact || contactResult;

            if (!contact?.name || !contact?.phone) {
                throw new Error(
                    "اطلاعات تماس به شکل معتبر دریافت نشد."
                );
            }

            renderConnection(container, trip, contact);

        } catch (error) {
            showMessage(
                container,
                "اطلاعات هماهنگی در دسترس نیست",
                error.message || "امکان دریافت اطلاعات سفر وجود ندارد."
            );
        }
    }


    function render(container, requestId, context) {
        initialize(container, requestId, context);

        return () => {
            container.replaceChildren();
        };
    }


    return { render };
})();
