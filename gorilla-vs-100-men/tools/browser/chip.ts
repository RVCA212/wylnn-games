/**
 * A desktop computer can do more than a phone. With `?chip=plain` in the address the game gets a graphics chip that has only
 * what every chip has, and with `?chip=old` one like in the oldest phones that can show the game at all. What does not work
 * there is then an error here too.
 */
const KEPT: Record<string, string[]> = { plain: ['core-features-and-limits'], old: [] };
const kept = KEPT[new URLSearchParams(location.search).get('chip') ?? ''];

if (kept && navigator.gpu) {
  const request = navigator.gpu.requestAdapter.bind(navigator.gpu);
  navigator.gpu.requestAdapter = async (options) => {
    const adapter = await request(options);
    if (!adapter) return null;
    const features = new Set(kept.filter((name) => adapter.features.has(name as GPUFeatureName)));
    console.log(`chip: has ${[...adapter.features].join(' ')}, keeps ${[...features].join(' ') || 'nothing'}`);
    return new Proxy(adapter, {
      get(target, key) {
        if (key === 'features') return features;
        const value = Reflect.get(target, key, target) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
}
