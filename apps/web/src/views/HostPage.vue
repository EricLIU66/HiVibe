<script setup lang="ts">
import { computed, ref } from "vue";
import { API_URL } from "../config";

type CreateEventResponse =
  | { ok: true; event: { code: string; title: string; settings: { requireLogin: boolean; preModeration: boolean } } }
  | { ok: false; error: string };

const title = ref("我的活动");
const requireLogin = ref(false);
const preModeration = ref(false);

const loading = ref(false);
const error = ref<string | null>(null);
const createdCode = ref<string | null>(null);

const eventLink = computed(() => (createdCode.value ? `/e/${createdCode.value}` : null));

async function onCreate() {
  loading.value = true;
  error.value = null;
  createdCode.value = null;
  try {
    const res = await fetch(`${API_URL}/api/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: title.value,
        settings: { requireLogin: requireLogin.value, preModeration: preModeration.value }
      })
    });
    const json = (await res.json()) as CreateEventResponse;
    if (!json.ok) {
      error.value = json.error;
      return;
    }
    createdCode.value = json.event.code;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "UNKNOWN";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <main style="max-width: 720px; margin: 24px auto; padding: 0 16px">
    <h1>主持人</h1>
    <div style="display: grid; gap: 12px">
      <label>
        标题
        <input v-model="title" />
      </label>

      <label>
        <input v-model="requireLogin" type="checkbox" />
        Require login (暂不支持真实登录，开启后匿名加入会被拒绝)
      </label>

      <label>
        <input v-model="preModeration" type="checkbox" />
        Pre-moderation (消息先进入待审核)
      </label>

      <button :disabled="loading" @click="onCreate">创建活动</button>

      <p v-if="error" style="color: #b42318">错误：{{ error }}</p>

      <div v-if="createdCode">
        <p>活动码：<b>{{ createdCode }}</b></p>
        <p>
          参与链接：
          <RouterLink :to="eventLink!">{{ eventLink }}</RouterLink>
        </p>
      </div>

      <p>
        <RouterLink to="/">返回加入页</RouterLink>
      </p>
    </div>
  </main>
</template>
