(() => {
  "use strict";

  const STORAGE_KEY = "blushstudy_v1";
  const RING_RADIUS = 106;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

  // Default persisted state
  const defaultState = {
    currentSubject: "General Study",
    workMinutes: 25,
    breakMinutes: 5,
    sessionNote: "",
    alarmTone: "buzz",
    dailyTarget: 4,
    subjects: {
      "General Study": { work: 25, break: 5 },
      "Mathematics": { work: 45, break: 10 },
      "Biology": { work: 25, break: 5 },
    },
    todos: [],
    logs: [],
  };

  let state = loadState();

  // Runtime timer state
  let mode = "focus"; // 'focus' | 'break'
  let isRunning = false;
  let totalSeconds = state.workMinutes * 60;
  let remainingSeconds = totalSeconds;
  let endTimestamp = null;
  let sessionStartTime = null;
  let timerInterval = null;
  let todoFilter = "all";

  // Audio buzzer state
  let audioCtx = null;
  let buzzerInterval = null;

  // DOM Elements
  const themeToggleBtn = document.getElementById("theme-toggle-btn");
  const themeIcon = themeToggleBtn.querySelector(".theme-icon");
  const themeLabel = themeToggleBtn.querySelector(".theme-label");

  const menuBtns = document.querySelectorAll(".menu-btn");
  const views = document.querySelectorAll(".view");
  const viewTitle = document.getElementById("view-title");
  const viewSubtitle = document.getElementById("view-subtitle");

  const liveClockEl = document.getElementById("live-clock");
  const liveDateEl = document.getElementById("live-date");
  const todayMinutesEl = document.getElementById("today-minutes");
  const targetsSummaryEl = document.getElementById("targets-summary");
  const todoBadgeEl = document.getElementById("todo-badge");
  const logBadgeEl = document.getElementById("log-badge");

  const subjectInput = document.getElementById("subject-input");
  const recentSubjectsEl = document.getElementById("recent-subjects");
  const workMinutesInput = document.getElementById("work-minutes");
  const breakMinutesInput = document.getElementById("break-minutes");
  const sessionNoteInput = document.getElementById("session-note");
  const applySubjectBtn = document.getElementById("apply-subject-btn");
  const presetBtns = document.querySelectorAll(".preset-btn");

  const timerCard = document.getElementById("timer-card");
  const modeTabs = document.querySelectorAll(".mode-tab");
  const activeSubjectDisplay = document.getElementById("active-subject-display");
  const timerDisplay = document.getElementById("timer-display");
  const timerStatus = document.getElementById("timer-status");
  const ringProgress = document.getElementById("ring-progress");
  const startPauseBtn = document.getElementById("start-pause-btn");
  const resetBtn = document.getElementById("reset-btn");
  const logNowBtn = document.getElementById("log-now-btn");

  const alarmToneSelect = document.getElementById("alarm-tone");
  const testSoundBtn = document.getElementById("test-sound-btn");
  const alarmModal = document.getElementById("alarm-modal");
  const alarmTitle = document.getElementById("alarm-title");
  const alarmMessage = document.getElementById("alarm-message");
  const dismissAlarmBtn = document.getElementById("dismiss-alarm-btn");

  const dailyTargetInput = document.getElementById("daily-target-input");
  const targetProgressFill = document.getElementById("target-progress-fill");
  const targetCaption = document.getElementById("target-caption");
  const todoForm = document.getElementById("todo-form");
  const todoTextInput = document.getElementById("todo-text");
  const todoSubjectInput = document.getElementById("todo-subject");
  const todoListEl = document.getElementById("todo-list");
  const todoEmptyEl = document.getElementById("todo-empty");
  const filterChips = document.querySelectorAll(".filter-chip");
  const clearDoneTodosBtn = document.getElementById("clear-done-todos");

  const subjectBreakdownEl = document.getElementById("subject-breakdown");
  const logTableBody = document.getElementById("log-table-body");
  const logEmptyEl = document.getElementById("log-empty");
  const totalLoggedLabel = document.getElementById("total-logged-label");
  const clearLogsBtn = document.getElementById("clear-logs-btn");

  // Initialize SVG ring
  ringProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`;
  ringProgress.style.strokeDashoffset = "0";

  // View metadata
  const VIEW_META = {
    pomodoro: {
      title: "Subject & Pomodoro Timer",
      subtitle: "Pick or write your subject, set your focus duration, and start studying.",
    },
    todos: {
      title: "To-Do List & Daily Targets",
      subtitle: "Plan your study goals and track how many targets you complete today.",
    },
    logs: {
      title: "Study Time Log",
      subtitle: "Review your logged study sessions and total time spent per subject.",
    },
  };

  // --- Theme Toggle ---
  let currentTheme = localStorage.getItem("blushstudy_theme") || "light";
  applyTheme(currentTheme);

  function applyTheme(theme) {
    currentTheme = theme;
    if (theme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
      themeIcon.textContent = "☀️";
      themeLabel.textContent = "Light Mode";
    } else {
      document.documentElement.removeAttribute("data-theme");
      themeIcon.textContent = "🌙";
      themeLabel.textContent = "Dark Mode";
    }
    localStorage.setItem("blushstudy_theme", theme);
  }

  themeToggleBtn.addEventListener("click", () => {
    applyTheme(currentTheme === "dark" ? "light" : "dark");
  });

  // --- Persistence ---
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(defaultState),
        ...parsed,
        subjects: { ...defaultState.subjects, ...(parsed.subjects || {}) },
        todos: Array.isArray(parsed.todos) ? parsed.todos : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  // --- Live Clock ---
  function updateLiveClock() {
    const now = new Date();
    liveClockEl.textContent = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    liveDateEl.textContent = now.toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  }

  // --- Navigation ---
  menuBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.view;
      menuBtns.forEach((b) => b.classList.toggle("active", b === btn));
      views.forEach((v) => v.classList.toggle("active", v.id === `view-${target}`));
      viewTitle.textContent = VIEW_META[target].title;
      viewSubtitle.textContent = VIEW_META[target].subtitle;
    });
  });

  // --- Web Audio Buzzer ---
  function ensureAudioContext() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playToneBurst(toneType) {
    ensureAudioContext();
    const now = audioCtx.currentTime;

    if (toneType === "buzz") {
      // Classic double-pulse buzzer
      [0, 0.22].forEach((offset) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(520, now + offset);
        osc.frequency.linearRampToValueAtTime(440, now + offset + 0.16);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.17);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.18);
      });
    } else if (toneType === "chime") {
      // Soft pastel chime chord
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.001, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.09 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.55);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.56);
      });
    } else {
      // Study bell
      [880, 1108.73].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.15);
        gain.gain.setValueAtTime(0.001, now + idx * 0.15);
        gain.gain.exponentialRampToValueAtTime(0.2, now + idx * 0.15 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.15 + 0.45);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.15);
        osc.stop(now + idx * 0.15 + 0.46);
      });
    }
  }

  function startBuzzerLoop() {
    stopBuzzerLoop();
    playToneBurst(state.alarmTone);
    buzzerInterval = setInterval(() => {
      playToneBurst(state.alarmTone);
    }, 1100);
  }

  function stopBuzzerLoop() {
    if (buzzerInterval) {
      clearInterval(buzzerInterval);
      buzzerInterval = null;
    }
  }

  testSoundBtn.addEventListener("click", () => {
    playToneBurst(state.alarmTone);
  });

  alarmToneSelect.addEventListener("change", () => {
    state.alarmTone = alarmToneSelect.value;
    saveState();
  });

  // --- Subject & Timer Configuration ---
  function renderRecentSubjects() {
    recentSubjectsEl.innerHTML = "";
    Object.entries(state.subjects).forEach(([name, cfg]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "subject-chip";
      btn.textContent = `${name} (${cfg.work}m)`;
      btn.addEventListener("click", () => {
        subjectInput.value = name;
        workMinutesInput.value = cfg.work;
        breakMinutesInput.value = cfg.break;
        applySubjectAndTimer();
      });
      recentSubjectsEl.appendChild(btn);
    });
  }

  function applySubjectAndTimer() {
    const cleanSubject = subjectInput.value.trim() || "General Study";
    const work = clampInt(workMinutesInput.value, 1, 180, 25);
    const brk = clampInt(breakMinutesInput.value, 1, 60, 5);
    const note = sessionNoteInput.value.trim();

    state.currentSubject = cleanSubject;
    state.workMinutes = work;
    state.breakMinutes = brk;
    state.sessionNote = note;
    state.subjects[cleanSubject] = { work, break: brk };

    workMinutesInput.value = work;
    breakMinutesInput.value = brk;
    subjectInput.value = cleanSubject;
    saveState();

    renderRecentSubjects();
    activeSubjectDisplay.textContent = cleanSubject;

    if (!isRunning) {
      resetTimer();
    }
  }

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      presetBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      workMinutesInput.value = btn.dataset.work;
      breakMinutesInput.value = btn.dataset.break;
      applySubjectAndTimer();
    });
  });

  applySubjectBtn.addEventListener("click", applySubjectAndTimer);

  // --- Pomodoro Timer ---
  function setMode(newMode) {
    mode = newMode;
    modeTabs.forEach((t) => t.classList.toggle("active", t.dataset.mode === newMode));
    resetTimer();
  }

  modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      if (isRunning) pauseTimer();
      setMode(tab.dataset.mode);
    });
  });

  function resetTimer() {
    pauseTimer();
    sessionStartTime = null;
    totalSeconds = (mode === "focus" ? state.workMinutes : state.breakMinutes) * 60;
    remainingSeconds = totalSeconds;
    timerStatus.textContent = mode === "focus" ? "Ready to focus" : "Ready for a break";
    startPauseBtn.textContent = mode === "focus" ? "▶ Start Focus" : "▶ Start Break";
    updateTimerDisplay();
  }

  function startTimer() {
    ensureAudioContext();
    if (remainingSeconds <= 0) {
      totalSeconds = (mode === "focus" ? state.workMinutes : state.breakMinutes) * 60;
      remainingSeconds = totalSeconds;
    }
    if (!sessionStartTime && mode === "focus") {
      sessionStartTime = new Date();
    }
    isRunning = true;
    endTimestamp = Date.now() + remainingSeconds * 1000;
    startPauseBtn.textContent = "⏸ Pause";
    timerStatus.textContent = mode === "focus" ? "Focusing..." : "Taking a break...";

    timerInterval = setInterval(tickTimer, 250);
  }

  function pauseTimer() {
    isRunning = false;
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    startPauseBtn.textContent = mode === "focus" ? "▶ Resume Focus" : "▶ Resume Break";
    if (remainingSeconds < totalSeconds && remainingSeconds > 0) {
      timerStatus.textContent = "Paused";
    }
  }

  function tickTimer() {
    const msLeft = endTimestamp - Date.now();
    remainingSeconds = Math.max(0, Math.ceil(msLeft / 1000));
    updateTimerDisplay();

    if (remainingSeconds <= 0) {
      handleTimerComplete();
    }
  }

  function handleTimerComplete() {
    clearInterval(timerInterval);
    timerInterval = null;
    isRunning = false;
    timerCard.classList.add("ringing");

    const finishedMode = mode;
    if (finishedMode === "focus") {
      const end = new Date();
      const start = sessionStartTime || new Date(end.getTime() - totalSeconds * 1000);
      addStudyLog({
        subject: state.currentSubject,
        note: state.sessionNote,
        startISO: start.toISOString(),
        endISO: end.toISOString(),
        minutes: Math.max(1, Math.round(totalSeconds / 60)),
      });
      sessionStartTime = null;
      alarmTitle.textContent = "Focus Session Complete!";
      alarmMessage.textContent = `Great job studying ${state.currentSubject}! Your session has been logged. Time for a ${state.breakMinutes}-minute break.`;
    } else {
      alarmTitle.textContent = "Break's Over!";
      alarmMessage.textContent = `Ready to jump back into ${state.currentSubject}?`;
    }

    alarmModal.classList.remove("hidden");
    startBuzzerLoop();
  }

  dismissAlarmBtn.addEventListener("click", () => {
    stopBuzzerLoop();
    alarmModal.classList.add("hidden");
    timerCard.classList.remove("ringing");
    setMode(mode === "focus" ? "break" : "focus");
  });

  startPauseBtn.addEventListener("click", () => {
    if (isRunning) {
      pauseTimer();
    } else {
      startTimer();
    }
  });

  resetBtn.addEventListener("click", resetTimer);

  logNowBtn.addEventListener("click", () => {
    if (mode !== "focus") return;
    const elapsedSeconds = totalSeconds - remainingSeconds;
    if (elapsedSeconds < 10) {
      timerStatus.textContent = "Study at least 10s to log";
      return;
    }
    const end = new Date();
    const start = sessionStartTime || new Date(end.getTime() - elapsedSeconds * 1000);
    const loggedMins = Math.max(1, Math.round(elapsedSeconds / 60));
    addStudyLog({
      subject: state.currentSubject,
      note: state.sessionNote,
      startISO: start.toISOString(),
      endISO: end.toISOString(),
      minutes: loggedMins,
    });
    resetTimer();
    timerStatus.textContent = `Logged ${loggedMins} min!`;
  });

  function updateTimerDisplay() {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    timerDisplay.textContent = formatted;
    document.title = isRunning ? `${formatted} • ${state.currentSubject}` : "BlushStudy — Smart Pomodoro & Subject Log";

    const progress = totalSeconds > 0 ? remainingSeconds / totalSeconds : 0;
    const offset = RING_CIRCUMFERENCE * (1 - progress);
    ringProgress.style.strokeDashoffset = String(offset);
  }

  // --- To-Do List & Daily Targets ---
  dailyTargetInput.addEventListener("change", () => {
    state.dailyTarget = clampInt(dailyTargetInput.value, 1, 50, 4);
    dailyTargetInput.value = state.dailyTarget;
    saveState();
    renderTodos();
  });

  todoForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = todoTextInput.value.trim();
    if (!text) return;
    const subject = todoSubjectInput.value.trim();
    state.todos.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      text,
      subject,
      done: false,
    });
    saveState();
    todoTextInput.value = "";
    todoSubjectInput.value = "";
    renderTodos();
  });

  filterChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      todoFilter = chip.dataset.filter;
      filterChips.forEach((c) => c.classList.toggle("active", c === chip));
      renderTodos();
    });
  });

  clearDoneTodosBtn.addEventListener("click", () => {
    state.todos = state.todos.filter((t) => !t.done);
    saveState();
    renderTodos();
  });

  function renderTodos() {
    const filtered = state.todos.filter((t) => {
      if (todoFilter === "pending") return !t.done;
      if (todoFilter === "done") return t.done;
      return true;
    });

    todoListEl.innerHTML = "";
    todoEmptyEl.classList.toggle("hidden", filtered.length > 0);

    filtered.forEach((todo) => {
      const li = document.createElement("li");
      li.className = `todo-item${todo.done ? " done" : ""}`;

      const check = document.createElement("input");
      check.type = "checkbox";
      check.className = "todo-check";
      check.checked = todo.done;
      check.addEventListener("change", () => {
        todo.done = check.checked;
        saveState();
        renderTodos();
      });

      const content = document.createElement("div");
      content.className = "todo-content";

      const title = document.createElement("span");
      title.className = "todo-title";
      title.textContent = todo.text;
      content.appendChild(title);

      if (todo.subject) {
        const tag = document.createElement("span");
        tag.className = "todo-tag";
        tag.textContent = todo.subject;
        content.appendChild(tag);
      }

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "icon-btn";
      delBtn.title = "Delete task";
      delBtn.textContent = "✕";
      delBtn.addEventListener("click", () => {
        state.todos = state.todos.filter((t) => t.id !== todo.id);
        saveState();
        renderTodos();
      });

      li.append(check, content, delBtn);
      todoListEl.appendChild(li);
    });

    const doneCount = state.todos.filter((t) => t.done).length;
    const pendingCount = state.todos.length - doneCount;
    const target = state.dailyTarget;
    const pct = Math.min(100, Math.round((doneCount / target) * 100));

    targetProgressFill.style.width = `${pct}%`;
    targetCaption.textContent = `${doneCount} of ${target} daily targets completed (${pct}%)`;
    targetsSummaryEl.textContent = `${doneCount} / ${target}`;
    todoBadgeEl.textContent = String(pendingCount);
  }

  // --- Study Logs ---
  function addStudyLog(entry) {
    state.logs.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      ...entry,
    });
    saveState();
    renderLogs();
  }

  clearLogsBtn.addEventListener("click", () => {
    if (state.logs.length === 0) return;
    state.logs = [];
    saveState();
    renderLogs();
  });

  function renderLogs() {
    logTableBody.innerHTML = "";
    logEmptyEl.classList.toggle("hidden", state.logs.length > 0);
    logBadgeEl.textContent = String(state.logs.length);

    let totalMinutes = 0;
    let todayMinutes = 0;
    const todayKey = new Date().toDateString();
    const bySubject = {};

    state.logs.forEach((log) => {
      totalMinutes += log.minutes;
      const start = new Date(log.startISO);
      const end = new Date(log.endISO);
      if (start.toDateString() === todayKey) {
        todayMinutes += log.minutes;
      }
      bySubject[log.subject] = (bySubject[log.subject] || 0) + log.minutes;

      const tr = document.createElement("tr");

      const tdSub = document.createElement("td");
      tdSub.innerHTML = `<strong>${escapeHtml(log.subject)}</strong>`;

      const tdNote = document.createElement("td");
      tdNote.textContent = log.note || "—";

      const tdTime = document.createElement("td");
      const dateStr = start.toLocaleDateString([], { month: "short", day: "numeric" });
      const startStr = start.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const endStr = end.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      tdTime.textContent = `${dateStr}, ${startStr} – ${endStr}`;

      const tdDur = document.createElement("td");
      tdDur.textContent = `${log.minutes} min`;

      const tdAct = document.createElement("td");
      const del = document.createElement("button");
      del.type = "button";
      del.className = "icon-btn";
      del.textContent = "✕";
      del.title = "Remove log";
      del.addEventListener("click", () => {
        state.logs = state.logs.filter((l) => l.id !== log.id);
        saveState();
        renderLogs();
      });
      tdAct.appendChild(del);

      tr.append(tdSub, tdNote, tdTime, tdDur, tdAct);
      logTableBody.appendChild(tr);
    });

    todayMinutesEl.textContent = `${todayMinutes} min`;
    totalLoggedLabel.textContent = `Total: ${totalMinutes} min`;

    subjectBreakdownEl.innerHTML = "";
    const entries = Object.entries(bySubject).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) {
      subjectBreakdownEl.innerHTML = `<p class="muted">Complete a session to see your subject breakdown.</p>`;
    } else {
      entries.forEach(([sub, mins]) => {
        const pill = document.createElement("div");
        pill.className = "breakdown-pill";
        pill.innerHTML = `<span>${escapeHtml(sub)}</span><strong>${mins} min</strong>`;
        subjectBreakdownEl.appendChild(pill);
      });
    }
  }

  // --- Helpers ---
  function clampInt(val, min, max, fallback) {
    const n = parseInt(val, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // --- Init ---
  subjectInput.value = state.currentSubject;
  workMinutesInput.value = state.workMinutes;
  breakMinutesInput.value = state.breakMinutes;
  sessionNoteInput.value = state.sessionNote;
  alarmToneSelect.value = state.alarmTone;
  dailyTargetInput.value = state.dailyTarget;
  activeSubjectDisplay.textContent = state.currentSubject;

  updateLiveClock();
  setInterval(updateLiveClock, 1000);
  renderRecentSubjects();
  updateTimerDisplay();
  renderTodos();
  renderLogs();
})();
