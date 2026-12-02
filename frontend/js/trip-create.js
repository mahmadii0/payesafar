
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
        const offset = -210;
        const localDate = new Date(date.getTime() - offset * 60000);

        return localDate.toISOString().slice(0, 16);
    }


    function toTehranRFC3339(localValue) {
        if (!localValue) {
            return "";
        }

        return localValue.length === 16
            ? `${localValue}:00+03:30`
            : `${localValue}+03:30`;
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

            const departureDate = new Date(toTehranRFC3339(departureValue));

            if (
                Number.isNaN(departureDate.getTime()) ||
                departureDate.getTime() <= Date.now()
            ) {
                throw new Error(
                    "زمان حرکت باید در آینده باشد."
                );
            }

            departureAt = toTehranRFC3339(departureValue);

        } else {
            departureAt = undefined;
        }

        return {
            type,
            role,

            ...(type === "inter_city"
                ? { destination_city: destination }
                : { destination_text: destination }),

            departure_mode: departureMode,
            departure_at: departureAt,
            max_companions: maxCompanions,
            notes
        };
    }


    function updateFormVisibility(state) {
        const type = state.typeSelect.value;
        const isInterCity = type === "inter_city";

        state.destinationInput.maxLength = isInterCity ? 100 : 120;
        state.cityLabel.textContent = !type ? "مقصد" : isInterCity
            ? "شهر مقصد"
            : "مقصد درون‌شهری";

        state.destinationInput.placeholder = !type ? "نام مقصد" : isInterCity
            ? "مثلاً اصفهان"
            : "مثلاً ایستگاه راه‌آهن، میدان آزادی...";

        const immediateOption = state.departureMode.querySelector(
            'option[value="immediate"]'
        );

        immediateOption.disabled = isInterCity;

        if (isInterCity && state.departureMode.value === "immediate") {
            state.departureMode.value = "scheduled";
        }

        const needsSchedule = isInterCity || state.departureMode.value === "scheduled" ||
            (!state.departureMode.value && Boolean(state.departureInput.value));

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
                "می‌توانی سفر درون‌شهری را برای حرکت نزدیک (۱۵ دقیقه دیگر) یا زمان دیگری ثبت کنی."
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
            "زمان حرکت بر اساس ساعت تهران ثبت می‌شود."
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
        capacityInput.max = "20";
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


    function reviewDraft(state, draft) {
        const received = [], applied = [];
        for (const [name, control] of Object.entries(state.draftControls)) {
            const value = draft?.[name];
            if (value == null) continue;
            received.push(name);
            let expected = typeof value === "string" ? value.trim() : "";
            if (control.tagName === "SELECT") {
                if (!Array.from(control.options).some(option => !option.disabled && option.value === expected)) continue;
            } else if (name === "maxCompanions") {
                expected = Number.isInteger(value) && value >= 1 && value <= 20 ? String(value) : "";
            } else if (name === "departureAt") {
                // The server has already converted this instant to Tehran wall time.
                expected = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}):00\+03:30$/.exec(expected)?.[1] ?? "";
                if (state.departureMode.value === "immediate" || expected <= getLocalDateTimeValue()) continue;
            } else if (expected.length > control.maxLength) {
                continue;
            }
            if (!expected) continue;
            // Browser inputs can silently blank or sanitize an invalid value.
            // Probe it off-form rather than destroying a previous edit.
            if (control.tagName === "INPUT") {
                const probe = control.cloneNode(false);
                probe.value = expected;
                if (probe.value !== expected || !probe.validity.valid) continue;
            }
            control.value = expected;
            if (name === "type") updateFormVisibility(state);
            if (control.value === expected) applied.push(name);
        }
        updateFormVisibility(state);
        if (window.tripPrefillDebug === true) console.debug("Trip prefill", {received, applied});
        return applied.length;
    }

    function setupAssistant(page, layout, state) {
        const key = "payesafar.tripPrefill.enabled";
        const panel = createElement("section", "trip-form-section");
        const label = createElement("label", "trip-form-label");
        const toggle = createElement("input");
        toggle.type = "checkbox";
        toggle.setAttribute("role", "switch");
        toggle.checked = true;
        try { toggle.checked = localStorage.getItem(key) !== "off"; } catch { /* Storage is optional. */ }
        label.append(toggle, " دستیار هوش مصنوعی ثبت سفر");

        const chat = createElement("form", "trip-create-form");
        const text = createElement("textarea", "trip-form-control");
        text.id = "tripDescription";
        text.rows = 3;
        text.required = true;
        text.maxLength = 1200;
        text.placeholder = "مثلاً: تا بیست دقیقه دیگر می‌خواهم به ایستگاه راه‌آهن بروم.";
        const send = createElement("button", "button button-primary", "دریافت پیش‌نویس");
        send.type = "submit";
        const skip = createElement("button", "button button-outline", "رد شدن و تکمیل دستی");
        skip.id = "skipTripAssistant";
        skip.type = "button";
        const actions = createElement("div", "trip-form-actions");
        actions.append(send, skip);
        chat.append(createField("سفرت را توضیح بده", text,
            "فقط با ارسال، متن برای OpenAI فرستاده می‌شود. اطلاعات شخصی ننویس. پیش‌نویس قابل ویرایش است و سفر را ثبت نمی‌کند."), actions);
        panel.append(label, chat);
        page.insertBefore(panel, layout);

        let request;
        // Manual mode starts with intentional defaults. Clear untouched defaults
        // once on the first draft, not on every missing or invalid suggestion.
        const untouched = new Map([state.typeSelect, state.roleSelect, state.departureMode,
            state.draftControls.maxCompanions].map(control => [control, control.value]));
        const markEdited = event => untouched.delete(event.target);
        state.form.addEventListener("input", markEdited);
        state.form.addEventListener("change", markEdited);
        function prepareDraft() {
            for (const [control, initial] of untouched) {
                if (control.value === initial) control.value = "";
            }
            untouched.clear();
            for (const select of [state.typeSelect, state.roleSelect, state.departureMode]) {
                if (!select.querySelector('option[value=""]')) {
                    const current = select.value;
                    select.prepend(new Option("انتخاب کنید", ""));
                    select.value = current;
                }
            }
            updateFormVisibility(state);
        }
        function display(ask) {
            request?.abort();
            request = null;
            send.disabled = false;
            send.textContent = "دریافت پیش‌نویس";
            text.value = "";
            chat.hidden = !ask;
            layout.hidden = ask;
        }
        display(toggle.checked);
        toggle.onchange = () => {
            try { localStorage.setItem(key, toggle.checked ? "on" : "off"); } catch { /* Private browsing. */ }
            clearMessage(state);
            display(toggle.checked);
        };
        skip.onclick = () => display(false);
        chat.onsubmit = async event => {
            event.preventDefault();
            if (request) return;
            const controller = new AbortController();
            request = controller;
            send.disabled = true;
            send.textContent = "در حال آماده‌سازی…";
            try {
                const draft = await window.apiRequest("/api/trips/prefill", {
                    method: "POST", body: { description: text.value }, signal: controller.signal
                });
                if (controller.signal.aborted) return;
                prepareDraft();
                const applied = reviewDraft(state, draft);
                display(false);
                if (!applied) {
                    showMessage(state, "هیچ مقدار قابل استفاده‌ای پیدا نشد. فرم را دستی تکمیل کن.");
                    return;
                }
                showMessage(state, "پیش‌نویس آماده است. مقادیر را بررسی و موارد خالی را تکمیل کن.", "success");
            } catch (error) {
                if (controller.signal.aborted) return;
                display(false);
                if (error.code === "AI_EMPTY_DRAFT") prepareDraft();
                showMessage(state, error.message + " می‌توانی فرم را دستی تکمیل کنی.");
            } finally {
                if (!request || request === controller) send.textContent = "دریافت پیش‌نویس";
            }
        };
        return () => request?.abort();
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
        state.draftControls = {
            type: state.typeSelect, role: state.roleSelect, destination: state.destinationInput,
            departureMode: state.departureMode, departureAt: state.departureInput,
            maxCompanions: form.elements.namedItem("maxCompanions"), notes: form.elements.namedItem("notes")
        };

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

        return setupAssistant(page, formLayout, state);
    }


    return { render };

})();
