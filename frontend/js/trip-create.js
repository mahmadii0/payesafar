
"use strict";

window.tripCreateView = (() => {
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


    function createField(labelText, control, hint = "") {
        const wrapper = createElement("div", "trip-form-field");
        const label = createElement("label", "trip-form-label", labelText);

        label.htmlFor = control.id;
        wrapper.append(label, control);

        if (hint) {
            wrapper.append(
                createElement("small", "trip-field-hint", hint)
            );
        }

        return wrapper;
    }


    function createSelect(id, name, options) {
        const select = createElement("select", "trip-form-control");

        select.id = id;
        select.name = name;
        select.required = true;

        options.forEach(({ value, label }) => {
            const option = createElement("option", "", label);
            option.value = value;
            select.append(option);
        });

        return select;
    }


    function getLocalDateTimeValue(date = new Date()) {
        const offset = date.getTimezoneOffset();
        const localDate = new Date(date.getTime() - offset * 60000);

        return localDate.toISOString().slice(0, 16);
    }


    function showMessage(state, message, type = "error") {
        state.message.hidden = false;
        state.message.className = `trip-form-message is-${type}`;
        state.message.textContent = message;
    }


    function clearMessage(state) {
        state.message.hidden = true;
        state.message.textContent = "";
    }


    function storePreviewTrip(trip) {
        try {
            sessionStorage.setItem(
                `payesafar-preview-trip-${trip.id}`,
                JSON.stringify(trip)
            );
        } catch {
            throw new Error(
                "ذخیره اطلاعات سفر در مرورگر امکان‌پذیر نیست."
            );
        }
    }


    function getTripPayload(state) {
        const formData = new FormData(state.form);

        const type = formData.get("type");
        const role = formData.get("role");
        const destination = String(
            formData.get("destination") || ""
        ).trim();

        const departureMode = formData.get("departureMode");
        const departureValue = formData.get("departureAt");

        const maxCompanions = Number(
            formData.get("maxCompanions")
        );

        const notes = String(
            formData.get("notes") || ""
        ).trim();

        if (!destination) {
            throw new Error("مقصد سفر را وارد کن.");
        }

        if (
            !Number.isInteger(maxCompanions) ||
            maxCompanions < 1
        ) {
            throw new Error(
                "تعداد همراهان باید حداقل یک نفر باشد."
            );
        }

        let departureAt;

        if (type === "inter_city" || departureMode === "scheduled") {
            if (!departureValue) {
                throw new Error(
                    "تاریخ و ساعت حرکت را مشخص کن."
                );
            }

            const departureDate = new Date(departureValue);

            if (
                Number.isNaN(departureDate.getTime()) ||
                departureDate.getTime() <= Date.now()
            ) {
                throw new Error(
                    "زمان حرکت باید در آینده باشد."
                );
            }

            departureAt = departureDate.toISOString();

        } else {
            departureAt = new Date().toISOString();
        }

        return {
            type,
            role,

            ...(type === "inter_city"
                ? { destination_city: destination }
                : { destination_text: destination }),

            departure_at: departureAt,
            max_companions: maxCompanions,
            notes
        };
    }


    function updateFormVisibility(state) {
        const type = state.typeSelect.value;
        const isInterCity = type === "inter_city";

        state.cityLabel.textContent = isInterCity
            ? "شهر مقصد"
            : "مقصد درون‌شهری";

        state.destinationInput.placeholder = isInterCity
            ? "مثلاً اصفهان"
            : "مثلاً ایستگاه راه‌آهن، میدان آزادی...";

        const immediateOption = state.departureMode.querySelector(
            'option[value="immediate"]'
        );

        immediateOption.disabled = isInterCity;

        if (isInterCity) {
            state.departureMode.value = "scheduled";
        }

        const needsSchedule = isInterCity ||
            state.departureMode.value === "scheduled";

        state.departureField.hidden = !needsSchedule;
        state.departureInput.required = needsSchedule;

        state.departureInput.min = getLocalDateTimeValue(
            new Date(Date.now() + 60000)
        );
    }


    function buildForm(state) {
        const form = createElement("form", "trip-create-form");
        form.noValidate = false;

        const routeSection = createElement(
            "section",
            "trip-form-section"
        );

        routeSection.append(
            createElement("span", "trip-form-section-number", "۰۱"),
            createElement("h2", "", "مشخصات مسیر"),
            createElement(
                "p",
                "",
                "نوع سفر و مقصدی را که از دانشگاه به آن می‌روی مشخص کن."
            )
        );

        state.typeSelect = createSelect("tripType", "type", [
            { value: "intra_city", label: "سفر درون‌شهری" },
            { value: "inter_city", label: "سفر بین‌شهری" }
        ]);

        state.roleSelect = createSelect("tripRole", "role", [
            { value: "driver", label: "راننده هستم" },
            { value: "passenger", label: "مسافر هستم" }
        ]);

        state.destinationInput = createElement(
            "input",
            "trip-form-control"
        );

        state.destinationInput.type = "text";
        state.destinationInput.name = "destination";
        state.destinationInput.id = "tripDestination";
        state.destinationInput.required = true;
        state.destinationInput.maxLength = 120;
        state.destinationInput.autocomplete = "off";

        state.destinationField = createField(
            "مقصد درون‌شهری",
            state.destinationInput
        );

        state.cityLabel = state.destinationField.querySelector(
            ".trip-form-label"
        );

        const formGrid = createElement("div", "trip-form-grid");

        formGrid.append(
            createField("نوع سفر", state.typeSelect),
            createField("نقش شما در سفر", state.roleSelect)
        );

        routeSection.append(
            formGrid,
            state.destinationField
        );


        const scheduleSection = createElement(
            "section",
            "trip-form-section"
        );

        scheduleSection.append(
            createElement("span", "trip-form-section-number", "۰۲"),
            createElement("h2", "", "زمان حرکت"),
            createElement(
                "p",
                "",
                "می‌توانی سفر درون‌شهری را برای همین لحظه یا زمان دیگری ثبت کنی."
            )
        );

        state.departureMode = createSelect(
            "departureMode",
            "departureMode",
            [
                { value: "immediate", label: "حرکت فوری" },
                { value: "scheduled", label: "زمان‌بندی مشخص" }
            ]
        );

        state.departureInput = createElement(
            "input",
            "trip-form-control"
        );

        state.departureInput.type = "datetime-local";
        state.departureInput.name = "departureAt";
        state.departureInput.id = "departureAt";

        state.departureField = createField(
            "تاریخ و ساعت حرکت",
            state.departureInput,
            "زمان حرکت بر اساس ساعت محلی ثبت می‌شود."
        );

        scheduleSection.append(
            createField("برنامه حرکت", state.departureMode),
            state.departureField
        );


        const capacitySection = createElement(
            "section",
            "trip-form-section"
        );

        capacitySection.append(
            createElement("span", "trip-form-section-number", "۰۳"),
            createElement("h2", "", "ظرفیت و توضیحات"),
            createElement(
                "p",
                "",
                "مشخص کن چند نفر دیگر می‌توانند به این سفر ملحق شوند."
            )
        );

        const capacityInput = createElement(
            "input",
            "trip-form-control"
        );

        capacityInput.type = "number";
        capacityInput.name = "maxCompanions";
        capacityInput.id = "maxCompanions";
        capacityInput.min = "1";
        capacityInput.step = "1";
        capacityInput.value = "2";
        capacityInput.required = true;

        const capacityField = createField(
            "حداکثر تعداد همراهان",
            capacityInput,
            "تعداد افراد قابل‌پذیرش، بدون احتساب ثبت‌کننده سفر."
        );

        const notesInput = createElement(
            "textarea",
            "trip-form-control"
        );

        notesInput.name = "notes";
        notesInput.id = "tripNotes";
        notesInput.rows = 4;
        notesInput.maxLength = 500;
        notesInput.placeholder =
            "توضیحات تکمیلی درباره سفر، زمان‌بندی یا شرایط همراهی...";

        const notesField = createField(
            "توضیحات اختیاری",
            notesInput
        );

        capacitySection.append(capacityField, notesField);


        const actions = createElement("div", "trip-form-actions");

        const submit = createElement(
            "button",
            "button button-primary trip-submit-button",
            "ثبت سفر و ایجاد لابی"
        );

        submit.type = "submit";

        const cancel = createElement(
            "a",
            "button button-outline",
            "بازگشت"
        );

        cancel.href = "#/overview";

        actions.append(cancel, submit);

        form.append(
            routeSection,
            scheduleSection,
            capacitySection,
            actions
        );

        state.form = form;
        state.submitButton = submit;

        return form;
    }


    async function handleSubmit(state) {
        clearMessage(state);

        if (!state.form.reportValidity()) {
            return;
        }

        let payload;

        try {
            payload = getTripPayload(state);
        } catch (error) {
            showMessage(state, error.message);
            return;
        }

        state.submitButton.disabled = true;
        state.submitButton.textContent = "در حال ثبت سفر...";

        try {
            let tripId;

            if (state.context.isLocalPreview) {
                tripId = `preview-trip-${Date.now()}`;

                const previewTrip = {
                    id: tripId,
                    owner_id: state.context.currentUser?.id,
                    owner: {
                        id: state.context.currentUser?.id,
                        name: state.context.currentUser?.name || "دانشجو"
                    },
                    status: "active",
                    ...payload
                };

                storePreviewTrip(previewTrip);

            } else {
                const result = await window.apiRequest(
                    "/api/trips",
                    {
                        method: "POST",
                        body: payload
                    }
                );

                const trip = result?.trip || result;
                tripId = trip?.id ?? trip?.ID;

                if (!tripId) {
                    throw new Error(
                        "سفر ثبت شد، اما شناسه سفر در پاسخ سرور موجود نیست."
                    );
                }
            }

            window.location.hash =
                `#/lobby/${encodeURIComponent(tripId)}`;

        } catch (error) {
            showMessage(
                state,
                error.message || "ثبت سفر با مشکل مواجه شد."
            );

            state.submitButton.disabled = false;
            state.submitButton.textContent = "ثبت سفر و ایجاد لابی";
        }
    }


    function render(container, context) {
        container.replaceChildren();

        const state = {
            context,
            form: null,
            typeSelect: null,
            roleSelect: null,
            destinationInput: null,
            destinationField: null,
            cityLabel: null,
            departureMode: null,
            departureInput: null,
            departureField: null,
            submitButton: null,
            message: null
        };

        const page = createElement("section", "trip-create-page");

        const heading = createElement(
            "div",
            "trip-create-heading"
        );

        heading.append(
            createElement(
                "span",
                "trip-create-kicker",
                "سفر تازه"
            ),
            createElement("h1", "", "مسیرت را ثبت کن."),
            createElement(
                "p",
                "",
                "اطلاعات سفر را تکمیل کن تا لابی اختصاصی آن ساخته شود و همراهان بتوانند درخواست بفرستند."
            )
        );

        const originNote = createElement(
            "div",
            "trip-origin-note"
        );

        originNote.append(
            createElement("span", "", "مبدأ ثابت سفر"),
            createElement("strong", "", "دانشگاه")
        );

        state.message = createElement(
            "div",
            "trip-form-message"
        );

        state.message.hidden = true;
        state.message.setAttribute("role", "alert");

        const form = buildForm(state);

        const formLayout = createElement(
            "div",
            "trip-create-layout"
        );

        const formMain = createElement(
            "div",
            "trip-create-main"
        );

        formMain.append(state.message, form);

        const sideNote = createElement(
            "aside",
            "trip-create-aside"
        );

        sideNote.append(
            createElement("span", "", "بعد از ثبت سفر"),
            createElement("h2", "", "فضای همراهان تو ساخته می‌شود."),
            createElement(
                "p",
                "",
                "در لابی می‌توانی درخواست‌های هم‌سفری را بررسی کنی، افراد را بپذیری یا رد کنی و ظرفیت باقی‌مانده را ببینی."
            )
        );

        const steps = createElement("ol", "trip-create-steps");

        [
            "ثبت مشخصات مسیر",
            "ایجاد لابی اختصاصی",
            "بررسی درخواست‌ها",
            "تکمیل ظرفیت همراهان"
        ].forEach((step, index) => {
            const item = createElement("li", "trip-create-step");

            item.append(
                createElement(
                    "span",
                    "trip-step-number",
                    String(index + 1).padStart(2, "0")
                ),
                createElement("span", "", step)
            );

            steps.append(item);
        });

        sideNote.append(steps);
        formLayout.append(formMain, sideNote);

        page.append(heading, originNote, formLayout);
        container.append(page);

        state.typeSelect.addEventListener("change", () => {
            updateFormVisibility(state);
        });

        state.departureMode.addEventListener("change", () => {
            updateFormVisibility(state);
        });

        state.form.addEventListener("submit", async (event) => {
            event.preventDefault();
            await handleSubmit(state);
        });

        updateFormVisibility(state);

        return () => {
            state.form.removeEventListener("submit", handleSubmit);
        };
    }


    return { render };

})();
