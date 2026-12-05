<script setup lang="ts">
import { icons } from "../icons";
defineProps<{ name: string }>();
</script>
<template>
  <svg
    class="ui-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path
      v-for="(d, index) in icons[name] || icons.settings"
      :key="index"
      :d="d"
    />
  </svg>
</template>
