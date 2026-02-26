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

const visibleMessages = computed(() => {
  return session.messages
    .filter((m) => m.kind === tab.value)
    .filter((m) => m.status === "approved")
    .slice()
    .sort((a, b) => {
      if (tab.value === "question") return b.upvotes - a.upvotes || a.createdAt - b.createdAt;
      return a.createdAt - b.createdAt;
    });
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
    const ack = await session.createMessage(tab.value, content.value);
    if (!ack.ok) {
      error.value = ack.error;
      return;
    }
    content.value = "";
  } finally {
    sending.value = false;
  }
}

async function onUpvote(messageId: string) {
  const ack = await session.upvoteMessage(messageId);
  if (!ack.ok) error.value = ack.error;
}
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
      <h3 style="margin: 0 0 8px">{{ tab === 'wall' ? '最新留言' : '热门问题' }}</h3>
      <div v-if="visibleMessages.length === 0" style="opacity: 0.7">暂无</div>

      <article
        v-for="m in visibleMessages"
        :key="m.id"
        style="border: 1px solid #ddd; border-radius: 8px; padding: 12px; margin-bottom: 8px"
      >
        <p style="margin: 0 0 8px">{{ m.content }}</p>
        <footer style="display: flex; justify-content: space-between; gap: 12px; opacity: 0.8">
          <span>{{ m.createdBy.displayName }}</span>
          <button v-if="tab === 'question'" @click="onUpvote(m.id)">顶 ({{ m.upvotes }})</button>
        </footer>
      </article>
    </section>
  </main>
</template>
