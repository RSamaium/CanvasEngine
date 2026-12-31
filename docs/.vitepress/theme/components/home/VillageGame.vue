<template>
  <div ref="root" class="village-game"></div>
</template>

<script setup lang="ts">
// The game of the home page, alone in its page. The driver of the agent stops
// the time of the whole page, so the home page shows this one in an iframe.
import { onMounted, ref } from 'vue'
import { VILLAGE_FAILED, VILLAGE_READY } from './village'

const root = ref<HTMLElement>()

onMounted(async () => {
  try {
    const [{ createDriver }, { bootstrapCanvas }, { default: Village }] = await Promise.all([
      import('@canvasengine/agent'),
      import('canvasengine'),
      import('./village.ce'),
    ])
    const driver = createDriver({ paused: true })
    await bootstrapCanvas(root.value!, Village)
    const missing = await driver.ready()
    if (missing) throw new Error(missing)
    await driver.step(2)
    ;(window as any).villageDriver = driver
    window.parent.postMessage(VILLAGE_READY, location.origin)
  } catch (error) {
    console.error(error)
    window.parent.postMessage(VILLAGE_FAILED, location.origin)
  }
})
</script>

<style>
html:has(.village-game),
body:has(.village-game) {
  height: 100%;
  margin: 0;
  overflow: hidden;
  background: #33434b;
}

.village-game {
  position: fixed;
  inset: 0;
}
</style>
