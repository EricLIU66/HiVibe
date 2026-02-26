import { createRouter, createWebHistory } from "vue-router";

import JoinPage from "./views/JoinPage.vue";
import EventPage from "./views/EventPage.vue";
import HostPage from "./views/HostPage.vue";
import ModerationPage from "./views/ModerationPage.vue";
import ScreenPage from "./views/ScreenPage.vue";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "join", component: JoinPage },
    { path: "/e/:code", name: "event", component: EventPage, props: true },
    { path: "/host", name: "host", component: HostPage },
    { path: "/m/:code", name: "moderation", component: ModerationPage, props: true },
    { path: "/screen/:code", name: "screen", component: ScreenPage, props: true }
  ]
});
