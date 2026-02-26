<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";

import { useSessionStore } from "../stores/session";

type Tab = "pending" | "all";

const route = useRoute();
const session = useSessionStore();

const code = computed(() => String(route.params.code ?? "").trim().toUpperCase());

function hostKeyStorageKey() {
  return `hivibe:hostKey:${code.value}`;
}

const hostKey = ref("");
const tab = ref<Tab>("pending");
const loading = ref(false);
const error = ref<string | null>(null);
const query = ref("");

const requireLogin = ref(false);
const preModeration = ref(false);
const rateWindowMs = ref(10_000);
const maxMessagesPerToken = ref(4);
const maxMessagesPerIp = ref(12);

const connected = computed(() => session.connected);
const pendingCount = computed(() => session.modPendingCount);

const messages = computed(() => {
  const all = session.modMessages.slice().sort((a, b) => b.createdAt - a.createdAt);
  if (tab.value === "all") return all;
  return all.filter((m) => m.status === "pending");
});

function normalizeForSearch(input: string) {
  return input
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ");
}

const filteredMessages = computed(() => {
  const q = normalizeForSearch(query.value);
  if (!q) return messages.value;
  return messages.value.filter((m) => {
    const hay = normalizeForSearch(`${m.content} ${m.createdBy.displayName} ${m.status}`);
    return hay.includes(q);
  });
});

function fmtTime(ms: number) {
  const d = new Date(ms);
  return d.toLocaleString();
}

async function joinAsMod() {
  error.value = null;
  loading.value = true;
  try {
    const res = await session.modJoin(code.value, hostKey.value);
    if (!res.ok) {
      error.value = res.error;
      return;
    }
    localStorage.setItem(hostKeyStorageKey(), hostKey.value.trim());
  } finally {
    loading.value = false;
  }
}

async function onSaveSettings() {
  error.value = null;
  const res = await session.updateEventSettings(code.value, hostKey.value, {
    requireLogin: requireLogin.value,
    preModeration: preModeration.value,
    rateLimit: {
      windowMs: rateWindowMs.value,
      maxMessagesPerToken: maxMessagesPerToken.value,
      maxMessagesPerIp: maxMessagesPerIp.value
    }
  });
  if (!res.ok) error.value = res.error;
}

watch(
  () => session.modEvent,
  (ev) => {
    if (!ev) return;
    requireLogin.value = ev.settings.requireLogin;
    preModeration.value = ev.settings.preModeration;
    rateWindowMs.value = ev.settings.rateLimit.windowMs;
    maxMessagesPerToken.value = ev.settings.rateLimit.maxMessagesPerToken;
    maxMessagesPerIp.value = ev.settings.rateLimit.maxMessagesPerIp;
  },
  { immediate: true }
);

async function onApprove(id: string) {
  error.value = null;
  const res = await session.approveMessage(code.value, hostKey.value, id);
  if (!res.ok) error.value = res.error;
}

async function onHide(id: string) {
  error.value = null;
  const res = await session.hideMessage(code.value, hostKey.value, id);
  if (!res.ok) error.value = res.error;
}

onMounted(() => {
  hostKey.value = localStorage.getItem(hostKeyStorageKey()) ?? "";
  if (hostKey.value) void joinAsMod();
});
</script>

<template>
  <main style="max-width: 960px; margin: 24px auto; padding: 0 16px">
    <header style="display: flex; justify-content: space-between; gap: 16px; align-items: baseline">
      <div>
        <h1 style="margin: 0">审核队列</h1>
        <p style="margin: 4px 0 0; opacity: 0.7">活动码：{{ code }}</p>
      </div>
      <p style="margin: 0; opacity: 0.7">{{ connected ? "已连接" : "未连接" }}</p>
    </header>

    <section style="margin-top: 16px; display: grid; gap: 8px">
      <label>
        Host key
        <input v-model="hostKey" autocomplete="off" />
      </label>
      <button :disabled="loading || !hostKey" @click="joinAsMod">进入审核</button>
      <p v-if="error" style="color: #b42318">错误：{{ error }}</p>
    </section>

    <section style="margin-top: 16px; display: flex; gap: 8px">
      <button :disabled="tab === 'pending'" @click="tab = 'pending'">待审核 ({{ pendingCount }})</button>
      <button :disabled="tab === 'all'" @click="tab = 'all'">全部</button>
    </section>

    <section style="margin-top: 12px; display: grid; gap: 8px">
      <label>
        搜索（内容/昵称/status）
        <input v-model="query" autocomplete="off" placeholder="例如：广告 / pending / 张三" />
      </label>
    </section>

    <section style="margin-top: 16px; border: 1px solid #ddd; border-radius: 10px; padding: 12px">
      <h3 style="margin: 0 0 8px">活动设置</h3>
      <div style="display: grid; gap: 8px">
        <label>
          <input v-model="requireLogin" type="checkbox" />
          Require login（开启后匿名加入会被拒绝）
        </label>
        <label>
          <input v-model="preModeration" type="checkbox" />
          Messages require approval（新消息先进入待审核）
        </label>

        <label>
          Window (ms)
          <input v-model.number="rateWindowMs" type="number" min="1000" max="120000" step="1000" />
        </label>
        <label>
          Max messages / token / window
          <input v-model.number="maxMessagesPerToken" type="number" min="1" max="50" />
        </label>
        <label>
          Max messages / IP / window
          <input v-model.number="maxMessagesPerIp" type="number" min="1" max="200" />
        </label>

        <button :disabled="!hostKey" @click="onSaveSettings">保存设置</button>
      </div>
    </section>

    <section style="margin-top: 16px">
      <div v-if="filteredMessages.length === 0" style="opacity: 0.7">暂无</div>
      <article
        v-for="m in filteredMessages"
        :key="m.id"
        style="border: 1px solid #ddd; border-radius: 10px; padding: 12px; margin-bottom: 10px"
      >
        <p style="margin: 0 0 10px">{{ m.content }}</p>
        <div style="display: flex; flex-wrap: wrap; gap: 12px; opacity: 0.8; font-size: 13px">
          <span>by {{ m.createdBy.displayName }}</span>
          <span>{{ fmtTime(m.createdAt) }}</span>
          <span>status: {{ m.status }}</span>
          <span>upvotes: {{ m.upvotes }}</span>
        </div>

        <div style="margin-top: 10px; display: flex; gap: 8px">
          <button :disabled="m.status === 'approved'" @click="onApprove(m.id)">Approve</button>
          <button :disabled="m.status === 'hidden'" @click="onHide(m.id)">Hide</button>
        </div>
      </article>
    </section>
  </main>
</template>
