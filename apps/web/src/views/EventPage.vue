<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import type { MessageKind } from "@hivibe/shared";
import { useSessionStore } from "../stores/session";

const route = useRoute();
const router = useRouter();
const session = useSessionStore();

const tab = ref<MessageKind>("wall");
const content = ref("");
const sending = ref(false);
const error = ref<string | null>(null);

const code = computed(() => String(route.params.code ?? "").toUpperCase());

const myMessages = computed(() => {
  return session.myMessages
    .filter((m) => m.kind === tab.value)
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt);
});

async function ensureJoined() {
  if (session.event?.code === code.value && session.participant) return;
  await router.push({ name: "join" });
}

onMounted(() => {
  void ensureJoined();
});

async function onSend() {
  error.value = null;
  sending.value = true;
  try {
    const ack = await session.createMyMessage(tab.value, content.value);
    if (!ack.ok) {
      error.value = ack.error;
      return;
    }
    content.value = "";
  } finally {
    sending.value = false;
  }
}

function fmtTime(ms: number) {
  return new Date(ms).toLocaleString();
}

// Participants only see their own message history on this page.
</script>

<template>
  <main style="max-width: 960px; margin: 24px auto; padding: 0 16px">
    <header style="display: flex; justify-content: space-between; align-items: baseline; gap: 12px">
      <div>
        <h2 style="margin: 0">{{ session.event?.title ?? "活动" }}</h2>
        <p style="margin: 0; opacity: 0.7">活动码：{{ code }}</p>
      </div>
      <p style="margin: 0">{{ session.participant?.displayName }}</p>
    </header>

    <section style="margin-top: 16px; display: flex; gap: 8px">
      <button :disabled="tab === 'wall'" @click="tab = 'wall'">留言墙</button>
      <button :disabled="tab === 'question'" @click="tab = 'question'">提问</button>
    </section>

    <section style="margin-top: 16px; display: grid; gap: 8px">
      <textarea v-model="content" rows="3" placeholder="说点什么..." />
      <button :disabled="sending" @click="onSend">发送</button>
      <p v-if="error" style="color: #b42318">错误：{{ error }}</p>
    </section>

    <section style="margin-top: 24px">
      <h3 style="margin: 0 0 8px">我的消息</h3>
      <div v-if="myMessages.length === 0" style="opacity: 0.7">暂无</div>
      <article
        v-for="m in myMessages"
        :key="m.id"
        style="border: 1px solid #eee; border-radius: 8px; padding: 10px; margin-bottom: 8px"
      >
        <p style="margin: 0 0 8px">{{ m.content }}</p>
        <footer style="display: flex; flex-wrap: wrap; gap: 12px; opacity: 0.75; font-size: 13px">
          <span>{{ fmtTime(m.createdAt) }}</span>
          <span>status: {{ m.status }}</span>
        </footer>
      </article>
    </section>
  </main>
</template>
