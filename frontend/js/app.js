
"use strict";

/* DOM Elements*/

const menuToggle = document.getElementById("menuToggle");
const mainNavigation = document.getElementById("mainNavigation");
const currentYear = document.getElementById("currentYear");

/*Mobile Navigation*/

function closeNavigation() {
    if (!menuToggle || !mainNavigation) {
        return;
    }

    menuToggle.classList.remove("is-open");
    mainNavigation.classList.remove("is-open");

    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute(
        "aria-label",
        "باز کردن منوی ناوبری"
    );
}

function toggleNavigation() {
    if (!menuToggle || !mainNavigation) {
        return;
    }

    const isOpen = menuToggle.getAttribute("aria-expanded") === "true";

    menuToggle.classList.toggle("is-open", !isOpen);
    mainNavigation.classList.toggle("is-open", !isOpen);

    menuToggle.setAttribute("aria-expanded", String(!isOpen));
    menuToggle.setAttribute(
        "aria-label",
        isOpen
            ? "باز کردن منوی ناوبری"
            : "بستن منوی ناوبری"
    );
}

/* Event Listeners*/

if (menuToggle && mainNavigation) {

    menuToggle.addEventListener("click", toggleNavigation);

    mainNavigation.addEventListener("click", (event) => {
        const clickedLink = event.target.closest("a");

        if (clickedLink) {
            closeNavigation();
        }
    });


    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            closeNavigation();
        }
    });


    window.addEventListener("resize", () => {
        if (window.innerWidth > 700) {
            closeNavigation();
        }
    });

}

/*Footer*/

if (currentYear) {
    currentYear.textContent = new Date().getFullYear();
}
