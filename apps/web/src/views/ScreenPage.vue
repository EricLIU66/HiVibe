<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import type { Message } from "@hivibe/shared";
import { useSessionStore } from "../stores/session";

type FlyItem = {
  key: string;
  content: string;
  displayName: string;
  lane: number;
  durationSec: number;
  createdAt: number;
};

const route = useRoute();
const router = useRouter();
const session = useSessionStore();

const code = computed(() => String(route.params.code ?? "").trim().toUpperCase());

const fly = ref<FlyItem[]>([]);
const error = ref<string | null>(null);
const ready = ref(false);

const viewportW = ref<number>(window.innerWidth);
const viewportH = ref<number>(window.innerHeight);

const lanes = computed(() => {
  const approxLaneHeight = 48;
  const n = Math.floor(viewportH.value / approxLaneHeight);
  return Math.max(6, Math.min(16, n));
});

let laneCursor = 0;
function nextLane() {
  const lane = laneCursor % lanes.value;
  laneCursor += 1;
  return lane;
}

function durationForMessage(m: { content: string }) {
  const len = m.content.length;
  const base = 10;
  const extra = Math.min(10, Math.floor(len / 10));
  return base + extra;
}

function enqueueMessage(m: Message) {
  const item: FlyItem = {
    key: `${m.id}_${m.createdAt}`,
    content: m.content,
    displayName: m.createdBy.displayName,
    lane: nextLane(),
    durationSec: durationForMessage(m),
    createdAt: m.createdAt
  };
  fly.value.push(item);
}

function onItemDone(key: string) {
  const idx = fly.value.findIndex((i) => i.key === key);
  if (idx >= 0) fly.value.splice(idx, 1);
}

function onResize() {
  viewportW.value = window.innerWidth;
  viewportH.value = window.innerHeight;
}

async function ensureJoined() {
  error.value = null;
  const res = await session.joinEvent(code.value, "屏幕");
  if (!res.ok) {
    error.value = res.error;
    return false;
  }
  return true;
}

function seedHistory() {
  const history = session.messages
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-24);

  history.forEach((m, idx) => {
    window.setTimeout(() => enqueueMessage(m), idx * 120);
  });
}

const lastProcessedLen = ref(0);
watch(
  () => session.messages.length,
  (len) => {
    if (!ready.value) return;
    for (let i = lastProcessedLen.value; i < len; i++) {
      const m = session.messages[i];
      if (m) enqueueMessage(m);
    }
    lastProcessedLen.value = len;
  }
);

onMounted(async () => {
  window.addEventListener("resize", onResize);

  const ok = await ensureJoined();
  if (!ok) {
    // Fall back to join page if event missing.
    if (error.value === "EVENT_NOT_FOUND") await router.push({ name: "join" });
    return;
  }

  lastProcessedLen.value = session.messages.length;
  seedHistory();
  ready.value = true;
});

onUnmounted(() => {
  window.removeEventListener("resize", onResize);
});
</script>

<template>
  <main class="screen">
    <div class="hud">
      <div class="hud__left">
        <div class="hud__title">HiVibe</div>
        <div class="hud__sub">{{ code }}</div>
      </div>
      <div class="hud__right">
        <div class="hud__dot" :class="{ 'hud__dot--on': session.connected }" />
        <div class="hud__status">{{ session.connected ? 'LIVE' : 'OFFLINE' }}</div>
      </div>
    </div>

    <div v-if="error" class="error">ERROR: {{ error }}</div>

    <section class="stage" :style="{ '--lanes': String(lanes), '--vw': String(viewportW) }">
      <div
        v-for="item in fly"
        :key="item.key"
        class="fly"
        :style="{
          top: `calc(${item.lane} * (100% / var(--lanes)) + 12px)`,
          animationDuration: `${item.durationSec}s`
        }"
        @animationend="onItemDone(item.key)"
      >
        <span class="fly__name">{{ item.displayName }}</span>
        <span class="fly__sep">:</span>
        <span class="fly__text">{{ item.content }}</span>
      </div>
    </section>
  </main>
</template>

<style scoped>
.screen {
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  background: radial-gradient(1200px 600px at 20% 10%, rgba(255, 255, 255, 0.08), transparent 60%),
    radial-gradient(1000px 500px at 90% 30%, rgba(255, 255, 255, 0.06), transparent 60%),
    linear-gradient(180deg, #0b1220, #070b13);
  color: rgba(255, 255, 255, 0.92);
}

.hud {
  position: absolute;
  top: 16px;
  left: 16px;
  right: 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  pointer-events: none;
}

.hud__title {
  font-size: 18px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.85;
}

.hud__sub {
  font-size: 14px;
  opacity: 0.7;
}

.hud__right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.hud__dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
}

.hud__dot--on {
  background: #22c55e;
  box-shadow: 0 0 22px rgba(34, 197, 94, 0.45);
}

.hud__status {
  font-size: 13px;
  opacity: 0.75;
}

.error {
  position: absolute;
  top: 64px;
  left: 16px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(180, 35, 24, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.18);
}

.stage {
  position: absolute;
  inset: 0;
  padding-top: 64px;
}

@keyframes fly {
  from {
    transform: translateX(100vw);
  }
  to {
    transform: translateX(-140vw);
  }
}

.fly {
  position: absolute;
  right: 0;
  white-space: nowrap;
  padding: 10px 14px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(10, 16, 28, 0.58);
  backdrop-filter: blur(8px);
  animation-name: fly;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
  will-change: transform;
}

.fly__name {
  font-weight: 600;
  opacity: 0.92;
}

.fly__sep {
  margin: 0 8px;
  opacity: 0.5;
}

.fly__text {
  opacity: 0.95;
}

@media (max-width: 700px) {
  .hud__title {
    font-size: 16px;
  }
  .fly {
    padding: 8px 12px;
  }
}
</style>
