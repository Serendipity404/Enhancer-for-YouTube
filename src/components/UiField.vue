<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from "vue";
import { label as translate, t } from "../i18n";
import type { Field, Value } from "../config";
import { fieldHints, units, sliders, optionLabel } from "../ui-meta";
const props = defineProps<{ field: Field; value: Value }>();
const emit = defineEmits<{ change: [event: Event]; preview:[value:number|string|null] }>();
const id = computed(() => `ye-${props.field.key}`);
const hint = computed(() => translate(props.field.hint || fieldHints[props.field.key] || ""));
const label = computed(() =>
  translate(props.field.label).replace(/\s*[（(](%|dB|px)[)）]/g, ""),
);
const slider = computed(() => sliders.has(props.field.key));
// Preview locally during input; only the native change event commits settings.
const draft = ref<number | null>(null);
const displayValue = computed(() => draft.value ?? props.value);
const rangeFill = computed(
  () =>
    `${Math.max(0, Math.min(100, ((Number(displayValue.value) - Number(props.field.min)) / (Number(props.field.max) - Number(props.field.min))) * 100))}%`,
);
function clearDraft() {
  if(draft.value!==null)emit('preview',null);
  draft.value = null;
}
function preview(event: Event) {
  const value = (event.target as HTMLInputElement).valueAsNumber;
  draft.value = Number.isFinite(value) ? value : null;
  emit('preview',draft.value);
}
function commit(event: Event) {
  clearDraft();
  emit("change", event);
}
watch([() => props.field.key, () => props.value], clearDraft, {
  flush: "sync",
});
onBeforeUnmount(clearDraft);
</script>
<template>
  <div
    class="field"
    :class="{ 'field-code': field.type === 'code', 'field-range': slider }"
  >
    <div class="field-copy">
      <label :for="id">{{ label }}</label>
      <p v-if="hint" :id="`${id}-hint`" class="field-hint">{{ hint }}</p>
    </div>
    <label v-if="field.type === 'check'" class="switch">
      <input
        :id="id"
        :data-setting="field.key"
        type="checkbox"
        role="switch"
        :aria-label="label"
        :aria-describedby="hint ? `${id}-hint` : undefined"
        :checked="!!value"
        @change="emit('change', $event)"
      />
      <span class="track" aria-hidden="true"></span>
    </label>
    <select
      v-else-if="field.type === 'select'"
      :id="id"
      :data-setting="field.key"
      :aria-describedby="hint ? `${id}-hint` : undefined"
      :value="value"
      @change="emit('change', $event)"
    >
      <option v-for="opt in field.options" :key="opt" :value="opt">
        {{ optionLabel(field.key, opt) }}
      </option>
    </select>
    <textarea
      v-else-if="field.type === 'code'"
      :id="id"
      :data-setting="field.key"
      :value="String(value)"
      :aria-describedby="hint ? `${id}-hint` : undefined"
      spellcheck="false"
      @change="emit('change', $event)"
    />
    <div
      v-else-if="field.type === 'number' || field.type === 'range'"
      class="range-controls"
      :class="{ 'number-only': !slider }"
    >
      <input
        v-if="slider"
        type="range"
        :aria-label="t('{label}滑条', { label })"
        :value="displayValue"
        :min="field.min"
        :max="field.max"
        :step="field.step"
        :style="{ '--range-fill': rangeFill }"
        @input="preview"
        @change="commit"
        @blur="clearDraft"
        @pointercancel="clearDraft"
        @keydown.esc="clearDraft"
      />
      <div class="number-field">
        <input
          :id="id"
          :data-setting="field.key"
          type="number"
          :aria-describedby="hint ? `${id}-hint` : undefined"
          :value="displayValue"
          :min="field.min"
          :max="field.max"
          :step="field.step"
          @change="commit"
        /><span v-if="units[field.key]" class="unit">{{
          units[field.key]
        }}</span>
      </div>
    </div>
    <div v-else-if="field.type === 'color'" class="color-field">
      <input
        :id="id"
        :data-setting="field.key"
        type="color"
        :value="value"
        @input="emit('preview', ($event.target as HTMLInputElement).value)"
        @blur="emit('preview',null)"
        @change="emit('preview',null);emit('change', $event)"
      /><span>{{ value }}</span>
    </div>
    <input
      v-else
      :id="id"
      :data-setting="field.key"
      :type="field.type"
      :aria-describedby="hint ? `${id}-hint` : undefined"
      :value="value"
      @change="emit('change', $event)"
    />
  </div>
</template>
