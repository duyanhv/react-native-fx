import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CURATED_SHADER_IDS } from '../effects/catalog';
import { manifest } from '../manifest';
import type { NativeFxSurfaceProps } from '../runtime/FxSurfaceView.types';

// The curated catalog (`CURATED_SHADER_IDS`) is the agnostic naming authority; every
// platform dispatch must cover it, or selecting an id silently renders the wrong shader.
// These tests read the native sources directly so drift fails CI, not a device.

const pkgRoot = join(__dirname, '..', '..');
const read = (...segments: string[]): string => readFileSync(join(pkgRoot, ...segments), 'utf8');

/** The native function/asset names underscore the hyphenated agnostic id. */
const underscored = (id: string): string => id.replace(/-/g, '_');

// The iOS interactive raster surface implements a documented subset (5 of 10); the rest
// have no raster fragment function and fire onFxError there. The hosted path does all 10.
const RASTER_SHADER_IDS = ['fractal-clouds', 'ink-smoke', 'liquid-chrome', 'loop', 'dots'] as const;

describe('curated shader catalog conformance', () => {
  it('lists ten unique curated ids', () => {
    expect(new Set(CURATED_SHADER_IDS).size).toBe(10);
  });

  it('has an MSL [[stitchable]] function for every id', () => {
    const metal = read('ios', 'Shaders', 'FxShaders.metal');
    for (const id of CURATED_SHADER_IDS) {
      expect(metal).toContain(`fx_stitchable_${underscored(id)}`);
    }
  });

  it('maps every id in the iOS hosted dispatch switch', () => {
    const swift = read('ios', 'FxShaderView.swift');
    for (const id of CURATED_SHADER_IDS) {
      expect(swift).toContain(`"${id}"`);
    }
  });

  it('maps every id in the Android AGSL dispatch switch', () => {
    const kotlin = read(
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'reactnativefx',
      'FxShaderView.kt'
    );
    for (const id of CURATED_SHADER_IDS) {
      expect(kotlin).toContain(`"${id}"`);
    }
  });

  it('ships an .agsl asset file for every id', () => {
    for (const id of CURATED_SHADER_IDS) {
      const path = join(
        pkgRoot,
        'android',
        'src',
        'main',
        'assets',
        'shaders',
        `${underscored(id)}.agsl`
      );
      expect(existsSync(path)).toBe(true);
    }
  });

  it('covers its documented raster subset on the iOS interactive surface', () => {
    const surface = read('ios', 'FxSurfaceView.swift');
    for (const id of RASTER_SHADER_IDS) {
      expect(CURATED_SHADER_IDS).toContain(id);
      expect(surface).toContain(`"${id}"`);
    }
  });
});

describe('manifest material node — tint + colorScheme uniforms', () => {
  it('declares tint as a color uniform with no default', () => {
    const tint = manifest.nodes.material.uniforms.tint;
    expect(tint.type).toBe('color');
    expect('default' in tint).toBe(false);
  });

  it('declares colorScheme as an enum uniform defaulting to system', () => {
    const cs = manifest.nodes.material.uniforms.colorScheme;
    expect(cs.type).toBe('enum');
    expect(cs.default).toBe('system');
    expect(cs.options).toEqual(['system', 'light', 'dark']);
  });
});

describe('manifest fill node', () => {
  it('declares the gradient/mesh render-target', () => {
    const fill = manifest.nodes.fill;
    expect(fill.kind).toBe('render-target');
    expect(fill.interaction).toBe('none');
  });

  it('exposes no uniforms in V1 — intensity is a surface prop, not a node uniform', () => {
    expect(Object.keys(manifest.nodes.fill.uniforms)).toEqual([]);
  });
});

describe('manifest shader node', () => {
  it('declares the fx-managed shader render-target', () => {
    const shader = manifest.nodes.shader;
    expect(shader.kind).toBe('render-target');
    expect(shader.interaction).toBe('fx');
  });

  it('exposes intensity as its only public uniform', () => {
    expect(Object.keys(manifest.nodes.shader.uniforms)).toEqual(['intensity']);
  });

  it('passes selected rung cadence as private native metadata', () => {
    const fxSurface = read('src', 'surface', 'Fx.tsx');
    const hostedBinding = read('src', 'runtime', 'FxHostedView.tsx');
    const surfaceBinding = read('src', 'runtime', 'FxSurfaceView.types.ts');
    const iosModule = read('ios', 'FxModule.swift');
    const androidModule = read(
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'reactnativefx',
      'FxModule.kt'
    );

    expect(fxSurface).toContain("const cadence = rung.cadence ?? 'static'");
    expect(fxSurface).toContain('cadence={cadence}');
    expect(hostedBinding).toContain('cadence?: Cadence');
    expect(surfaceBinding).toContain('cadence?: Cadence');
    expect(iosModule).toContain('Prop("cadence")');
    expect(androidModule).toContain('Prop("cadence")');
  });

  it('keeps the iOS coordinator out of frame production APIs', () => {
    const coordinator = read('ios', 'FxPresentationLoopCoordinator.swift');
    expect(coordinator).toContain('FxPresentationLoopDecision');
    expect(coordinator).toContain('applyPresentationLoopDecision');
    expect(coordinator).not.toContain('CADisplayLink');
    expect(coordinator).not.toContain('MTKView');
    expect(coordinator).not.toContain('TimelineView');
    expect(coordinator).not.toContain('Choreographer');
  });

  it('fails missing or unknown direct-mount cadence open to display-rate', () => {
    const hosted = read('ios', 'FxHostedView.swift');
    const surface = read('ios', 'FxSurfaceView.swift');
    const coordinator = read('ios', 'FxPresentationLoopCoordinator.swift');
    const androidHosted = read(
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'reactnativefx',
      'FxHostedView.kt'
    );
    const androidSurface = read(
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'reactnativefx',
      'FxSurfaceView.kt'
    );

    expect(coordinator).toContain('?? .displayRate');
    expect(hosted).toContain('pendingCadence: FxPresentationLoopCadence = .displayRate');
    expect(surface).toContain('pendingCadence: FxPresentationLoopCadence = .displayRate');
    expect(androidHosted).toContain('pendingCadence: String = "display-rate"');
    expect(androidSurface).toContain('pendingCadence = "display-rate"');
  });

  it('schedules a trailing native flush when scroll pressure expires', () => {
    const coordinator = read('ios', 'FxPresentationLoopCoordinator.swift');
    expect(coordinator).toContain('UIApplication.didBecomeActiveNotification');
    expect(coordinator).toContain('scheduleScrollDeadlineFlush');
    expect(coordinator).toContain('DispatchQueue.main.asyncAfter');
    expect(coordinator).toContain(
      'scrollView.bounds.insetBy(dx: -visibilityMargin, dy: -visibilityMargin)'
    );
  });
});

describe('manifest source node', () => {
  it('declares the third driver, hosted-only and effect-targeted', () => {
    const source = manifest.nodes.source;
    expect(source.kind).toBe('driver');
    // The hosted ScrollView self-gestures.
    expect(source.interaction).toBe('self');
  });

  it('ships the iOS render-server rung and the Android best-effort UI-thread rung', () => {
    const source = manifest.nodes.source;
    expect(source.lower.ios).toHaveLength(1);
    expect(source.lower.android).toHaveLength(1);

    const iosRung = source.lower.ios[0];
    expect(iosRung.target).toBe('effect');
    expect(iosRung.requires).toEqual({ os: 17, substrate: 'hosted' });
    // Scroll is the clock — no perpetual loop, so no cadence.
    expect(iosRung.clock).toBe('none');
    expect('cadence' in iosRung).toBe(false);

    const androidRung = source.lower.android[0];
    expect(androidRung.via).toBe('native');
    expect(androidRung.primitive).toBe('ScrollView');
    expect(androidRung.applyVia).toBe('onScrollChanged');
    expect(androidRung.target).toBe('effect');
    expect(androidRung.requires).toEqual({ os: 21, substrate: 'hosted' });
    // Event-driven offset reader — no perpetual loop, so no cadence.
    expect(androidRung.clock).toBe('none');
    expect('cadence' in androidRung).toBe(false);
  });
});

describe('manifest clock node', () => {
  it('ships the content phase rung on both native platforms', () => {
    const clock = manifest.nodes.clock;
    expect(clock.kind).toBe('driver');
    expect(Object.keys(clock.properties)).toEqual([
      'opacity',
      'scale',
      'translateX',
      'translateY',
      'rotate',
    ]);

    for (const platform of ['ios', 'android'] as const) {
      const rung = clock.lower[platform][0];
      expect(rung.via).toBe('native');
      expect(rung.target).toBe('content');
      expect(rung.clock).toBe('timeline');
      expect(rung.cadence).toBe('ambient');
      expect(rung.requires.substrate).toBe('expo-view');
    }
  });

  it('registers the private phase host and public event remap on both platforms', () => {
    const binding = read('src', 'runtime', 'FxPhaseView.tsx');
    const surface = read('src', 'surface', 'FxView.tsx');
    const iosModule = read('ios', 'FxModule.swift');
    const androidModule = read(
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'reactnativefx',
      'FxModule.kt'
    );

    expect(binding).toContain("'FxPhaseView'");
    expect(surface).toContain('onFxPhaseChange={handlePhaseChange}');
    expect(iosModule).toContain('View(FxPhaseView.self)');
    expect(iosModule).toContain('Events("onFxPhaseChange")');
    expect(androidModule).toContain('View(FxPhaseView::class)');
    expect(androidModule).toContain('Events("onFxPhaseChange")');
  });
});

describe('dragAxis prop plumbing (DEF-011 Phase 1)', () => {
  it('has dragAxis in NativeFxSurfaceProps as an optional union', () => {
    const props: Partial<NativeFxSurfaceProps> = {};
    props.dragAxis = 'horizontal';
    expect(props.dragAxis).toBe('horizontal');
    props.dragAxis = 'vertical';
    expect(props.dragAxis).toBe('vertical');
    props.dragAxis = 'both';
    expect(props.dragAxis).toBe('both');
    props.dragAxis = undefined;
    expect(props.dragAxis).toBeUndefined();
  });

  it('registers dragAxis as a native prop in FxModule.swift', () => {
    const swift = read('ios', 'FxModule.swift');
    expect(swift).toContain('"dragAxis"');
  });

  it('registers dragAxis as a native prop in FxModule.kt', () => {
    const kotlin = read(
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'reactnativefx',
      'FxModule.kt'
    );
    expect(kotlin).toContain('"dragAxis"');
  });

  it('has axis-aware shouldFail predicate in FxPressHandler.swift', () => {
    const swift = read('ios', 'FxPressHandler.swift');
    expect(swift).toContain('"horizontal"');
    expect(swift).toContain('"vertical"');
    expect(swift).toContain('"both"');
  });

  it('has axis-aware shouldFail predicate in FxPressHandler.kt', () => {
    const kotlin = read(
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'reactnativefx',
      'FxPressHandler.kt'
    );
    expect(kotlin).toContain('"horizontal"');
    expect(kotlin).toContain('"vertical"');
    expect(kotlin).toContain('"both"');
  });
});

describe('drag/tilt uniform ABI (DEF-011 Phase 2)', () => {
  it('appends drag and tilt to the Swift FxUniforms struct', () => {
    const swift = read('ios', 'FxSurfaceView.swift');
    expect(swift).toContain('var drag = SIMD2<Float>.zero');
    expect(swift).toContain('var tilt = SIMD2<Float>.zero');
  });

  it('appends drag and tilt to the MSL FxUniforms struct', () => {
    const metal = read('ios', 'Shaders', 'FxShaders.metal');
    expect(metal).toContain('float2 drag;');
    expect(metal).toContain('float2 tilt;');
  });

  it('adds drag and tilt to every [[stitchable]] signature', () => {
    const metal = read('ios', 'Shaders', 'FxShaders.metal');
    for (const id of CURATED_SHADER_IDS) {
      const functionName = `fx_stitchable_${underscored(id)}`;
      const start = metal.indexOf(functionName);
      expect(start).toBeGreaterThan(-1);
      const signatureEnd = metal.indexOf(')', start);
      const signature = metal.slice(start, signatureEnd + 1);
      expect(signature).toContain('float2 drag');
      expect(signature).toContain('float2 tilt');
    }
  });

  it('passes idle drag/tilt defaults from the hosted SwiftUI call site', () => {
    const swift = read('ios', 'FxShaderView.swift');
    expect(swift).toContain('.float2(0, 0)');
  });

  it('declares drag and tilt uniforms in the AGSL dots shader', () => {
    const agsl = read('android', 'src', 'main', 'assets', 'shaders', 'dots.agsl');
    expect(agsl).toContain('uniform vec2 drag;');
    expect(agsl).toContain('uniform vec2 tilt;');
  });
});

describe('drag/tilt masking math (DEF-011 Phase 2)', () => {
  const clamp = (value: number): number => Math.max(-1, Math.min(1, value));

  function computeDragTilt(
    originUV: { x: number; y: number },
    currentUV: { x: number; y: number },
    dragAxis: 'horizontal' | 'vertical' | 'both'
  ): { drag: { x: number; y: number }; tilt: { x: number; y: number } } {
    const tilt = {
      x: clamp((currentUV.x - 0.5) * 2),
      y: clamp((currentUV.y - 0.5) * 2),
    };
    const dx = clamp(currentUV.x - originUV.x);
    const dy = clamp(currentUV.y - originUV.y);
    const drag =
      dragAxis === 'horizontal'
        ? { x: dx, y: 0 }
        : dragAxis === 'vertical'
          ? { x: 0, y: dy }
          : { x: dx, y: dy };
    return { drag, tilt };
  }

  it('computes full 2D tilt from the current pointer position', () => {
    const { tilt } = computeDragTilt({ x: 0.5, y: 0.5 }, { x: 0.75, y: 0.25 }, 'horizontal');
    expect(tilt).toEqual({ x: 0.5, y: -0.5 });
  });

  it('masks horizontal drag to the x axis only', () => {
    const { drag } = computeDragTilt({ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.9 }, 'horizontal');
    expect(drag.x).toBe(0.5);
    expect(drag.y).toBe(0);
  });

  it('masks vertical drag to the y axis only', () => {
    const { drag } = computeDragTilt({ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.9 }, 'vertical');
    expect(drag.x).toBe(0);
    expect(drag.y).toBeCloseTo(0.4);
  });

  it('keeps both components for dragAxis="both"', () => {
    const { drag } = computeDragTilt({ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.9 }, 'both');
    expect(drag.x).toBe(0.5);
    expect(drag.y).toBeCloseTo(0.4);
  });

  it('clamps drag and tilt to [-1, 1]', () => {
    const { drag, tilt } = computeDragTilt({ x: 0, y: 0 }, { x: 1, y: 1 }, 'both');
    expect(drag).toEqual({ x: 1, y: 1 });
    expect(tilt).toEqual({ x: 1, y: 1 });
  });

  it('returns zero drag when the pointer has not moved', () => {
    const { drag } = computeDragTilt({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, 'both');
    expect(drag).toEqual({ x: 0, y: 0 });
  });
});
