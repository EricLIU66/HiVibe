<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";

import { useSessionStore } from "../stores/session";

const router = useRouter();
const session = useSessionStore();

const code = ref("");
const displayName = ref("");
const loading = ref(false);
const error = ref<string | null>(null);

async function onJoin() {
  error.value = null;
  loading.value = true;
  try {
    const res = await session.joinEvent(code.value, displayName.value);
    if (!res.ok) {
      error.value = res.error;
      return;
    }
    await router.push({ name: "event", params: { code: session.event!.code } });
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <main style="max-width: 720px; margin: 24px auto; padding: 0 16px">
    <h1>HiVibe</h1>
    <p>输入活动码与昵称加入。</p>

    <div style="display: grid; gap: 12px">
      <label>
        活动码
        <input v-model="code" autocomplete="off" />
      </label>

      <label>
        昵称
        <input v-model="displayName" autocomplete="off" />
      </label>

      <button :disabled="loading" @click="onJoin">加入</button>

      <p v-if="error" style="color: #b42318">错误：{{ error }}</p>

      <p>
        <RouterLink to="/host">我是主持人</RouterLink>
      </p>
    </div>
  </main>
</template>
