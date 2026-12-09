(() => {
    "use strict";
    const figure = document.getElementById("batch-figure");
    const choices = figure.querySelectorAll("[data-batch]");
    const readout = figure.querySelector("[data-batch-readout]");
    for (const button of choices) {
        button.addEventListener("click", () => {
            const together = button.dataset.batch === "one";
            figure.dataset.batchMode = button.dataset.batch;
            for (const choice of choices) choice.setAttribute("aria-pressed", String(choice === button));
            readout.textContent = together
                ? "发出 1 条渲染命令。轮到它执行时，依次更新轿车、卡车、轮胎这 3 组的实例缓冲。"
                : "发出 3 条渲染命令，3 个 SceneProxy 各更新自己的实例缓冲。";
        });
    }

    const links = [...document.querySelectorAll(".toc a")];
    const headings = links.map(link => document.querySelector(link.hash));
    let pending = false;
    function markSection() {
        pending = false;
        let current = 0;
        headings.forEach((heading, i) => {
            if (heading.getBoundingClientRect().top <= 100) current = i;
        });
        links.forEach((link, i) => {
            if (i === current) link.setAttribute("aria-current", "location");
            else link.removeAttribute("aria-current");
        });
    }
    window.addEventListener("scroll", () => {
        if (!pending) {
            pending = true;
            window.requestAnimationFrame(markSection);
        }
    }, { passive: true });
    markSection();
})();
