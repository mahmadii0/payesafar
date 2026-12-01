
"use strict";

window.profileView = (() => {
    const AUDIO_OPTIONS = [
        { value: "quiet", label: "فضای آرام و سکوت" },
        { value: "music", label: "گوش دادن به موسیقی" },
        { value: "podcast", label: "گوش دادن به پادکست" }
    ];

    const TALK_OPTIONS = [
        { value: "1", label: "کم؛ ترجیح می‌دهم کمتر صحبت کنم" },
        { value: "2", label: "متوسط؛ گفت‌وگوی متعادل" },
        { value: "3", label: "زیاد؛ از گفت‌وگو لذت می‌برم" }
    ];

    const PUNCTUALITY_OPTIONS = [
        { value: "1", label: "انعطاف‌پذیرم" },
        { value: "2", label: "نسبتاً دقیق بودن زمان مهم است" },
        { value: "3", label: "وقت‌شناسی برایم بسیار مهم است" }
    ];

    const TRAVEL_STYLE_OPTIONS = [
        { value: "planned", label: "برنامه‌ریزی‌شده" },
        { value: "flexible", label: "منعطف" },
        { value: "relaxed", label: "آرام و بدون عجله" }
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


    function getProfile(payload) {
        return payload?.user ||
            payload?.profile ||
            payload;
    }


    function getPreferences(profile) {
        return profile?.preferences || null;
    }


    function getInitials(name) {
        const parts = String(name || "")
            .trim()
            .split(/\s+/)
            .filter(Boolean);

        if (!parts.length) {
            return "ه";
        }

        return Array.from(parts[0])[0];
    }


    function formatDate(value) {
        if (!value) {
            return "ثبت نشده";
        }

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "ثبت نشده";
        }

        return new Intl.DateTimeFormat("fa-IR", {
            dateStyle: "long",
            timeZone: "Asia/Tehran"
        }).format(date);
    }


    function isPreferencesComplete(preferences) {
        if (!preferences) {
            return false;
        }

        return (
            AUDIO_OPTIONS.some((item) => item.value === preferences.audio) &&
            Number.isInteger(Number(preferences.talk_level)) &&
            Number(preferences.talk_level) >= 1 &&
            Number(preferences.talk_level) <= 3 &&
            Number.isInteger(Number(preferences.punctuality)) &&
            Number(preferences.punctuality) >= 1 &&
            Number(preferences.punctuality) <= 3 &&
            TRAVEL_STYLE_OPTIONS.some(
                (item) => item.value === preferences.travel_style
            )
        );
    }


    function createAccountInfo(label, value) {
        const item = createElement("div", "profile-info-row");

        item.append(
            createElement("span", "", label),
            createElement("strong", "", value || "ثبت نشده")
        );

        return item;
    }


    function createSelectField(name, label, options, value, hint = "") {
        const field = createElement("div", "trip-form-field");
        const labelElement = createElement(
            "label",
            "trip-form-label",
            label
        );

        const select = createElement(
            "select",
            "trip-form-control"
        );

        select.name = name;
        select.id = `profile-${name}`;
        select.required = true;

        const placeholder = createElement(
            "option",
            "",
            "انتخاب کن"
        );

        placeholder.value = "";
        placeholder.disabled = true;
        select.append(placeholder);

        options.forEach((item) => {
            const option = createElement(
                "option",
                "",
                item.label
            );

            option.value = item.value;
            select.append(option);
        });

        if (value !== null && value !== undefined && value !== "") {
            select.value = String(value);
        } else {
            select.value = "";
        }

        labelElement.htmlFor = select.id;

        field.append(labelElement, select);

        if (hint) {
            field.append(
                createElement("small", "trip-field-hint", hint)
            );
        }

        return {
            field,
            control: select
        };
    }


    function createCheckboxField(name, title, description, checked) {
        const field = createElement(
            "label",
            "profile-checkbox-option"
        );

        const input = createElement(
            "input",
            "profile-checkbox-input"
        );

        input.type = "checkbox";
        input.name = name;
        input.checked = Boolean(checked);
        input.id = `profile-${name}`;

        const copy = createElement("span", "profile-checkbox-copy");

        copy.append(
            createElement("strong", "", title),
            createElement("small", "", description)
        );

        field.append(input, copy);

        return {
            field,
            control: input
        };
    }


    function createFormSection(number, title, description) {
        const section = createElement("section", "trip-form-section");

        section.append(
            createElement(
                "span",
                "trip-form-section-number",
                number
            ),
            createElement("h2", "", title),
            createElement("p", "", description)
        );

        return section;
    }


    function createNotice() {
        const notice = createElement("div", "trip-form-message");

        notice.hidden = true;
        notice.setAttribute("role", "status");
        notice.setAttribute("aria-live", "polite");

        return notice;
    }


    function showNotice(notice, message, type = "success") {
        notice.hidden = false;
        notice.className = `trip-form-message is-${type}`;
        notice.textContent = message;
    }


    function clearNotice(notice) {
        notice.hidden = true;
        notice.textContent = "";
        notice.className = "trip-form-message";
    }


    function getPreviewProfile(context) {
        const currentUser = context.currentUser || {};

        let savedPreferences = null;

        try {
            const saved = sessionStorage.getItem(
                "payesafar-preview-preferences"
            );

            savedPreferences = saved ? JSON.parse(saved) : null;

        } catch {
            savedPreferences = null;
        }

        return {
            id: currentUser.id || "local-preview-user",
            name: currentUser.name || "دانشجو",
            email: currentUser.email || "student@example.edu",
            phone: currentUser.phone || "09120000000",
            created_at: currentUser.created_at || new Date().toISOString(),
            preferences: savedPreferences || {
                audio: "music",
                talk_level: 2,
                smokes: false,
                accepts_smoking: false,
                punctuality: 3,
                travel_style: "flexible"
            }
        };
    }


    function buildAccountCard(profile) {
        const card = createElement(
            "aside",
            "profile-account-card"
        );

        const header = createElement("div", "profile-account-header");

        const avatar = createElement(
            "span",
            "profile-avatar",
            getInitials(profile.name)
        );

        avatar.setAttribute("aria-hidden", "true");

        const identity = createElement("div", "profile-identity");

        identity.append(
            createElement(
                "span",
                "profile-account-kicker",
                "حساب کاربری"
            ),
            createElement(
                "h2",
                "",
                profile.name || "کاربر پایه‌سفر"
            ),
            createElement(
                "p",
                "",
                "عضو پایه‌سفر"
            )
        );

        header.append(avatar, identity);

        const details = createElement(
            "div",
            "profile-account-details"
        );

        details.append(
            createAccountInfo(
                "نام و نام خانوادگی",
                profile.name
            ),
            createAccountInfo(
                "ایمیل",
                profile.email
            ),
            createAccountInfo(
                "شماره تلفن همراه",
                profile.phone
            ),
            createAccountInfo(
                "تاریخ عضویت",
                formatDate(profile.created_at)
            )
        );

        const privacyNote = createElement(
            "div",
            "profile-privacy-note"
        );

        privacyNote.append(
            createElement(
                "span",
                "profile-privacy-mark",
                "i"
            ),
            createElement(
                "p",
                "",
                "اطلاعات حساب در این بخش فقط برای مشاهده نمایش داده می‌شوند. تغییر نام، ایمیل و شماره تلفن به پشتیبانی API ویرایش پروفایل نیاز دارد."
            )
        );

        card.append(header, details, privacyNote);

        return card;
    }


    function buildPreferencesForm(state) {
        const preferences = getPreferences(state.profile) || {};

        const form = createElement(
            "form",
            "trip-create-main profile-preferences-form"
        );

        form.noValidate = false;

        const formHeader = createElement(
            "div",
            "profile-preferences-heading"
        );

        const headingCopy = createElement("div");

        headingCopy.append(
            createElement(
                "span",
                "trip-create-kicker",
                "سازگاری در سفر"
            ),
            createElement(
                "h2",
                "",
                "ترجیحات سفر"
            ),
            createElement(
                "p",
                "",
                "این موارد کمک می‌کنند هم‌سفرانی با سبک نزدیک‌تر به خودت پیدا کنی."
            )
        );

        const completionBadge = createElement(
            "span",
            `profile-completion-badge ${
                isPreferencesComplete(preferences)
                    ? "is-complete"
                    : "is-incomplete"
            }`,
            isPreferencesComplete(preferences)
                ? "تکمیل‌شده"
                : "نیازمند تکمیل"
        );

        formHeader.append(headingCopy, completionBadge);

        const message = createNotice();

        state.message = message;

        const audioSection = createFormSection(
            "۰۱",
            "فضای داخل مسیر",
            "مشخص کن در طول مسیر چه نوع فضایی را ترجیح می‌دهی."
        );

        const audioGrid = createElement("div", "trip-form-grid");

        const audioField = createSelectField(
            "audio",
            "ترجیح صوتی",
            AUDIO_OPTIONS,
            preferences.audio,
            "سکوت، موسیقی یا پادکست"
        );

        const talkField = createSelectField(
            "talk_level",
            "میزان تمایل به گفت‌وگو",
            TALK_OPTIONS,
            preferences.talk_level,
            "سطح ۱ کم، سطح ۲ متوسط و سطح ۳ زیاد"
        );

        audioGrid.append(
            audioField.field,
            talkField.field
        );

        audioSection.append(audioGrid);


        const scheduleSection = createFormSection(
            "۰۲",
            "زمان‌بندی و سبک سفر",
            "انتظارت از زمان حرکت و نحوه پیش رفتن سفر را مشخص کن."
        );

        const scheduleGrid = createElement("div", "trip-form-grid");

        const punctualityField = createSelectField(
            "punctuality",
            "اهمیت وقت‌شناسی",
            PUNCTUALITY_OPTIONS,
            preferences.punctuality,
            "سطح بالاتر یعنی حساسیت بیشتر نسبت به زمان‌بندی"
        );

        const travelStyleField = createSelectField(
            "travel_style",
            "سبک سفر",
            TRAVEL_STYLE_OPTIONS,
            preferences.travel_style
        );

        scheduleGrid.append(
            punctualityField.field,
            travelStyleField.field
        );

        scheduleSection.append(scheduleGrid);


        const considerationSection = createFormSection(
            "۰۳",
            "ملاحظات سفر",
            "برای هماهنگی بهتر، وضعیت و ترجیح خودت را مشخص کن."
        );

        const checkboxList = createElement(
            "div",
            "profile-checkbox-list"
        );

        const smokesField = createCheckboxField(
            "smokes",
            "سیگار می‌کشم",
            "این مورد در بررسی سازگاری سفر لحاظ می‌شود.",
            preferences.smokes
        );

        const acceptsSmokingField = createCheckboxField(
            "accepts_smoking",
            "حضور هم‌سفر سیگاری را می‌پذیرم",
            "برای افراد غیرسیگاری، مشخص می‌کند که با حضور فرد سیگاری مشکلی ندارند یا نه.",
            preferences.accepts_smoking
        );

        checkboxList.append(
            smokesField.field,
            acceptsSmokingField.field
        );

        considerationSection.append(checkboxList);


        const information = createElement(
            "div",
            "profile-preferences-information"
        );

        information.append(
            createElement(
                "strong",
                "",
                "نحوه استفاده از ترجیحات"
            ),
            createElement(
                "p",
                "",
                "امتیاز سازگاری توسط سامانه محاسبه می‌شود. تکمیل ترجیحات برای ارسال درخواست هم‌سفری لازم است."
            )
        );


        const actions = createElement(
            "div",
            "trip-form-actions profile-form-actions"
        );

        const saveButton = createElement(
            "button",
            "button button-primary profile-save-button",
            "ذخیره ترجیحات"
        );

        saveButton.type = "submit";

        const resetButton = createElement(
            "button",
            "button button-outline profile-reset-button",
            "بازنشانی تغییرات"
        );

        resetButton.type = "button";
        resetButton.addEventListener("click", () => {
            renderProfileContent(state, {
                keepNotice: false
            });
        });

        state.saveButton = saveButton;

        actions.append(resetButton, saveButton);

        form.append(
            formHeader,
            message,
            audioSection,
            scheduleSection,
            considerationSection,
            information,
            actions
        );

        state.controls = {
            audio: audioField.control,
            talkLevel: talkField.control,
            punctuality: punctualityField.control,
            travelStyle: travelStyleField.control,
            smokes: smokesField.control,
            acceptsSmoking: acceptsSmokingField.control
        };

        form.addEventListener("submit", (event) => {
            event.preventDefault();
            savePreferences(state);
        });

        return form;
    }


    function renderProfileContent(state) {
        const preferences = getPreferences(state.profile);

        const page = createElement("section", "account-page profile-page");

        const heading = createElement(
            "section",
            "account-page-heading"
        );

        const headingCopy = createElement(
            "div",
            "account-page-heading-copy"
        );

        headingCopy.append(
            createElement(
                "span",
                "account-page-kicker",
                "حساب و تنظیمات"
            ),
            createElement(
                "h1",
                "",
                "پروفایل و ترجیحات"
            ),
            createElement(
                "p",
                "",
                "اطلاعات حساب و شیوه ترجیحی خودت برای هم‌سفر شدن را مدیریت کن."
            )
        );

        heading.append(headingCopy);

        const layout = createElement("div", "profile-layout");

        const accountCard = buildAccountCard(state.profile);
        const preferencesForm = buildPreferencesForm(state);

        layout.append(accountCard, preferencesForm);

        page.append(heading, layout);

        state.container.replaceChildren(page);
    }


    function getPreferencesPayload(state) {
        const controls = state.controls;

        return {
            audio: controls.audio.value,
            talk_level: Number(controls.talkLevel.value),
            smokes: controls.smokes.checked,
            accepts_smoking: controls.acceptsSmoking.checked,
            punctuality: Number(controls.punctuality.value),
            travel_style: controls.travelStyle.value
        };
    }


    function validatePreferences(payload) {
        if (!payload.audio) {
            return "ترجیح صوتی را انتخاب کن.";
        }

        if (
            !Number.isInteger(payload.talk_level) ||
            payload.talk_level < 1 ||
            payload.talk_level > 3
        ) {
            return "میزان تمایل به گفت‌وگو را مشخص کن.";
        }

        if (
            !Number.isInteger(payload.punctuality) ||
            payload.punctuality < 1 ||
            payload.punctuality > 3
        ) {
            return "اهمیت وقت‌شناسی را مشخص کن.";
        }

        if (!payload.travel_style) {
            return "سبک سفر را انتخاب کن.";
        }

        return "";
    }


    async function savePreferences(state) {
        if (state.saving || state.disposed) {
            return;
        }

        clearNotice(state.message);

        const payload = getPreferencesPayload(state);
        const validationMessage = validatePreferences(payload);

        if (validationMessage) {
            showNotice(
                state.message,
                validationMessage,
                "error"
            );

            return;
        }

        state.saving = true;
        state.saveButton.disabled = true;
        state.saveButton.textContent = "در حال ذخیره...";

        try {
            if (state.context.isLocalPreview) {
                sessionStorage.setItem(
                    "payesafar-preview-preferences",
                    JSON.stringify(payload)
                );

            } else {
                await window.apiRequest(
                    "/api/me/preferences",
                    {
                        method: "PUT",
                        body: payload
                    }
                );
            }

            state.profile.preferences = payload;

            const page = state.container.querySelector(
                ".profile-preferences-heading"
            );

            const oldBadge = page?.querySelector(
                ".profile-completion-badge"
            );

            if (oldBadge) {
                oldBadge.className =
                    "profile-completion-badge is-complete";

                oldBadge.textContent = "تکمیل‌شده";
            }

            showNotice(
                state.message,
                "ترجیحات سفر با موفقیت ذخیره شد.",
                "success"
            );

        } catch (error) {
            let message = error.message ||
                "ذخیره ترجیحات با مشکل مواجه شد.";

            if (error.code === "INVALID_PREFERENCES") {
                message = "مقادیر واردشده معتبر نیستند. انتخاب‌ها را بررسی کن.";
            }

            showNotice(
                state.message,
                message,
                "error"
            );

        } finally {
            state.saving = false;

            if (!state.disposed) {
                state.saveButton.disabled = false;
                state.saveButton.textContent = "ذخیره ترجیحات";
            }
        }
    }


    async function loadProfile(state) {
        if (state.disposed) {
            return;
        }

        state.container.replaceChildren(
            createElement(
                "div",
                "account-loading",
                "در حال دریافت اطلاعات پروفایل..."
            )
        );

        try {
            let profile;

            if (state.context.isLocalPreview) {
                profile = getPreviewProfile(state.context);

            } else {
                const result = await window.apiRequest(
                    "/api/me",
                    { signal: state.controller.signal }
                );

                profile = getProfile(result);
            }

            if (state.disposed || state.controller.signal.aborted) {
                return;
            }

            if (!profile || !profile.id) {
                throw new Error(
                    "اطلاعات حساب کاربری به شکل معتبر دریافت نشد."
                );
            }

            state.profile = profile;
            renderProfileContent(state);

        } catch (error) {
            if (
                error.name === "AbortError" ||
                state.disposed
            ) {
                return;
            }

            const errorPanel = createElement(
                "div",
                "account-error"
            );

            errorPanel.append(
                createElement(
                    "strong",
                    "",
                    "دریافت اطلاعات پروفایل ناموفق بود."
                ),
                createElement(
                    "p",
                    "",
                    error.message
                )
            );

            const retry = createElement(
                "button",
                "account-retry-button",
                "تلاش دوباره"
            );

            retry.type = "button";
            retry.addEventListener("click", () => {
                loadProfile(state);
            });

            errorPanel.append(retry);
            state.container.replaceChildren(errorPanel);
        }
    }


    function render(container, context) {
        const state = {
            container,
            context,
            profile: null,
            controller: new AbortController(),
            controls: null,
            message: null,
            saveButton: null,
            saving: false,
            disposed: false
        };

        loadProfile(state);

        return () => {
            state.disposed = true;
            state.controller.abort();
        };
    }


    return { render };

})();
