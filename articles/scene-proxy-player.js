(() => {
    "use strict";

    const frameCount = 12;
    const phaseCount = 4;

    function startPlayer(root) {
        const select = (query) => root.querySelector(query);
        const stations = Array.from(root.querySelectorAll("[data-phase]"));
        const modes = Array.from(root.querySelectorAll("[data-mode]"));
        const parts = Array.from(root.querySelectorAll("[data-part]"));
        const actions = Object.fromEntries(Array.from(root.querySelectorAll("[data-action]"), (button) =>
            [button.dataset.action, button]));
        const frameInput = select("input[name=frame]");
        const frameOutput = select("[data-field=frame]");
        const poseOutput = select("[data-field=pose]");
        const pendingOutput = select("[data-field=pending]");
        const explanation = select("[data-field=explain]");
        const canvas = select("canvas.scene");
        const view = typeof window.createProxyView === "function" ? window.createProxyView(canvas) : null;
        frameInput.min = "0";
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

        const state = { mode: "drive", part: "body", phase: 1, frame: 3 };
        let timer = null;

        function update() {
            const { mode, part, phase, frame } = state;
            const previousFrame = Math.max(0, frame - 1);
            const gtFrame = frame;
            const rtFrame = phase >= 2 ? frame : previousFrame;
            const gpuFrame = phase >= 3 ? frame : previousFrame;
            const isDrive = mode === "drive";
            const isBody = part === "body";
            const atStart = frame === 0;
            const moving = !atStart && (isDrive || !isBody);
            const position = (n) => isDrive ? n * 20 : 0;
            const pose = (n) => isBody ? `${position(n)} cm` : `${position(n)} cm / ${n * 30}°`;
            const target = isBody ? "车身代理的组件变换" : "车轮 ISM 组的实例数据";
            const updates = isBody ? "车身组件变换" : isDrive ? "轮组位置和四条实例旋转" : "左前轮这一条实例变换";
            const version = (n) => `F${String(n).padStart(2, "0")} · ${pose(n)}`;
            const queueValue = moving && phase === 1 ? version(frame) : "空";
            const stationValues = [version(gtFrame), queueValue, version(rtFrame), version(gpuFrame)];
            const owners = [
                isBody ? "车身组件" : "轮胎 ISM · 实例表",
                "渲染命令",
                isBody ? "车身 SceneProxy" : "轮胎 SceneProxy",
                isBody ? "GPU · 车身网格" : "GPU · 实例化轮胎"
            ];
            const phaseDetails = [
                `游戏线程已写好${updates}。渲染线程和画面仍用帧 ${previousFrame} 的状态。`,
                `帧 ${frame} 的更新已入队，等待渲染线程写入${target}。此时画面用的是帧 ${previousFrame}。`,
                `渲染线程已更新${target}。画面仍来自帧 ${previousFrame}，等待下一步绘制。`,
                `绘制读取${target}，画面现在使用帧 ${frame} 的位姿。`
            ];

            root.dataset.activePhase = String(phase);
            root.dataset.mode = mode;
            root.dataset.part = part;

            for (const button of modes) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
            for (const button of parts) button.setAttribute("aria-pressed", String(button.dataset.part === part));
            for (const station of stations) {
                const index = Number(station.dataset.phase);
                station.dataset.state = index === phase ? "current" : index < phase ? "complete" : "waiting";
                if (index === phase) station.setAttribute("aria-current", "step");
                else station.removeAttribute("aria-current");
                station.querySelector("small").textContent = owners[index];
                station.querySelector("[data-station-value]").textContent = stationValues[index];
            }

            frameInput.value = String(frame);
            frameInput.setAttribute("aria-valuetext", `第 ${frame} 帧，共 ${frameCount} 帧`);
            frameOutput.textContent = `${frame} / ${frameCount}`;
            const label = isBody ? "车身前向位移" : "轮组前向位移 / 左前轮累计自转";
            poseOutput.textContent = `${label}。游戏线程 ${pose(gtFrame)} · 渲染线程 ${pose(rtFrame)} · 画面 ${pose(gpuFrame)}。`;
            pendingOutput.textContent = moving
                ? ["尚未入队", `队列待处理：帧 ${frame} · ${updates}`, "本帧更新已由渲染线程取出", "本帧没有待处理更新"][phase]
                : atStart ? "队列为空" : "车身没有自己的位姿更新。切到左前轮可查看实例更新。";
            explanation.textContent = atStart ? "帧 0 是静止的起点。三个位置读数都是初始值，队列为空。点下一步可以进入帧 1。"
                : moving ? phaseDetails[phase] : [
                "游戏线程只改左前轮条目。切到左前轮，可查看这条更新。",
                "队列里的快照属于车轮 ISM 组。车身组件没有新的位置要提交。",
                "渲染线程应用轮组的实例数据，车身代理的位姿保持原样。",
                "车身保持原位。画面中只有左前轮的自转走到了这一帧。"
            ][phase];

            actions.play.textContent = timer === null ? "播放" : "暂停";
            actions.play.setAttribute("aria-pressed", String(timer !== null));
            actions["previous-frame"].disabled = atStart;
            actions["next-frame"].disabled = frame === frameCount;
            actions["previous-phase"].disabled = atStart;
            actions["next-phase"].disabled = frame === frameCount && phase === phaseCount - 1;

            view?.render({ ...state, gtFrame, rtFrame, gpuFrame });
        }

        function pause() {
            if (timer === null) return;
            window.clearInterval(timer);
            timer = null;
            explanation.setAttribute("aria-live", "polite");
        }

        function movePhase(delta) {
            const currentStep = state.frame === 0 ? -1 : (state.frame - 1) * phaseCount + state.phase;
            const step = currentStep + delta;
            if (step < -1 || step >= frameCount * phaseCount) return false;
            if (step === -1) {
                state.frame = 0;
                state.phase = 0;
                return true;
            }
            state.frame = Math.floor(step / phaseCount) + 1;
            state.phase = step % phaseCount;
            return true;
        }

        function choose(callback) {
            pause();
            callback();
            update();
        }

        for (const button of modes) button.addEventListener("click", () => choose(() => { state.mode = button.dataset.mode; }));
        for (const button of parts) button.addEventListener("click", () => choose(() => { state.part = button.dataset.part; }));
        for (const station of stations) station.addEventListener("click", () => choose(() => {
            if (state.frame === 0) state.frame = 1;
            state.phase = Number(station.dataset.phase);
        }));

        frameInput.addEventListener("input", () => choose(() => {
            state.frame = Number(frameInput.value);
            if (state.frame === 0) state.phase = 0;
        }));
        actions["previous-phase"].addEventListener("click", () => choose(() => movePhase(-1)));
        actions["next-phase"].addEventListener("click", () => choose(() => movePhase(1)));
        actions["previous-frame"].addEventListener("click", () => choose(() => { state.frame = Math.max(0, state.frame - 1); if (!state.frame) state.phase = 0; }));
        actions["next-frame"].addEventListener("click", () => choose(() => { state.frame = Math.min(frameCount, state.frame + 1); }));
        actions.reset.addEventListener("click", () => choose(() => {
            state.frame = 0;
            state.phase = 0;
            view?.resetView();
        }));
        actions.play.addEventListener("click", () => {
            if (timer !== null) {
                pause();
            } else {
                if (state.frame === frameCount && state.phase === phaseCount - 1) {
                    state.frame = 1;
                    state.phase = 0;
                }
                explanation.setAttribute("aria-live", "off");
                timer = window.setInterval(() => {
                    if (!movePhase(1) || (state.frame === frameCount && state.phase === phaseCount - 1)) pause();
                    update();
                }, reducedMotion.matches ? 1100 : 650);
            }
            update();
        });

        reducedMotion.addEventListener("change", () => choose(() => {}));
        document.addEventListener("visibilitychange", () => {
            if (document.hidden && timer !== null) choose(() => {});
        });
        update();
    }

    document.querySelectorAll("[data-proxy-player]").forEach(startPlayer);
})();
