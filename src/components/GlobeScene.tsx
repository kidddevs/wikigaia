import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe, { GlobeMethods } from "react-globe.gl";
import * as THREE from "three";
import { useStore } from "../store";
import { CATEGORIES, CATEGORY_BY_ID, categoryColor, primaryCategory } from "../data/categories";
import { aggregateCountries } from "../lib/aggregate";
import { formatYear } from "../lib/format";
import type { CategoryId, CountryFeature, Person } from "../types";

const BASE = import.meta.env.BASE_URL;

const CAT_INDEX = Object.fromEntries(CATEGORIES.map((c, i) => [c.id, i])) as Record<CategoryId, number>;

const VERTEX = `
attribute vec3 aColor;
attribute float aSize;
attribute float aYear;
attribute float aCat;

uniform float uYear;
uniform float uMask;
uniform float uScale;

varying vec3 vColor;
varying float vAlive;

float bitAt(float mask, float idx) {
  return mod(floor(mask / pow(2.0, idx)), 2.0);
}

void main() {
  vColor = aColor;
  float catOn = bitAt(uMask, aCat);
  float alive = step(aYear, uYear) * catOn;
  vAlive = alive;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = alive * aSize * (uScale / -mv.z);
  gl_Position = projectionMatrix * mv;
  if (alive < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
  }
}
`;

const FRAGMENT = `
varying vec3 vColor;
varying float vAlive;

void main() {
  if (vAlive < 0.5) discard;
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c);
  if (d > 0.5) discard;
  float alpha = smoothstep(0.5, 0.12, d);
  gl_FragColor = vec4(vColor, alpha * 0.85);
}
`;

function useWindowSize() {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function GlobeScene() {
  const globeRef = useRef<GlobeMethods>();
  const pointsRef = useRef<THREE.Points | null>(null);
  const peopleRef = useRef<Person[]>([]);
  const visibleRef = useRef<(p: Person) => boolean>(() => true);
  const raycasterRef = useRef(new THREE.Raycaster());

  const [ready, setReady] = useState(false);
  const [countries, setCountries] = useState<CountryFeature[]>([]);
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null);
  const [hover, setHover] = useState<{ person: Person; x: number; y: number } | null>(null);
  const size = useWindowSize();

  const people = useStore((s) => s.people);
  const active = useStore((s) => s.active);
  const year = useStore((s) => s.year);
  const selectedPerson = useStore((s) => s.selectedPerson);
  const selectedCountry = useStore((s) => s.selectedCountry);
  const migration = useStore((s) => s.migration);
  const showMigration = useStore((s) => s.showMigration);
  const resetSignal = useStore((s) => s.resetSignal);
  const selectCountry = useStore((s) => s.selectCountry);

  const countryStats = useMemo(() => aggregateCountries(people), [people]);

  // Birth -> death arcs for the connection layer, capped for performance.
  const arcs = useMemo(() => {
    if (!showMigration) return [];
    return people
      .filter((p) => migration[p.id] && active[primaryCategory(p)] && p.year <= year)
      .sort((a, b) => b.score - a.score)
      .slice(0, 700)
      .map((p) => ({
        id: p.id,
        startLat: p.lat,
        startLng: p.lon,
        endLat: migration[p.id].lat,
        endLng: migration[p.id].lon,
        color: categoryColor(primaryCategory(p)),
      }));
  }, [people, migration, showMigration, active, year]);

  useEffect(() => {
    fetch(BASE + "data/countries.geojson")
      .then((r) => r.json())
      .then((d) => setCountries(d.features as CountryFeature[]))
      .catch(() => {});
  }, []);

  useEffect(() => {
    peopleRef.current = people;
  }, [people]);

  useEffect(() => {
    visibleRef.current = (p) => {
      const state = useStore.getState();
      return state.active[primaryCategory(p)] && p.year <= state.year;
    };
  }, []);

  const handleReady = useCallback(() => {
    const g = globeRef.current;
    if (!g) return;
    g.pointOfView({ lat: 18, lng: 8, altitude: 2.4 }, 0);
    const controls = g.controls() as unknown as {
      autoRotate: boolean;
      autoRotateSpeed: number;
      enableDamping: boolean;
      dampingFactor: number;
      minDistance: number;
      maxDistance: number;
      addEventListener: (name: string, fn: () => void) => void;
    };
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.3;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 106;
    controls.maxDistance = 520;
    controls.addEventListener("start", () => {
      controls.autoRotate = false;
    });
    g.renderer().setPixelRatio(Math.min(window.devicePixelRatio, 2));
    setReady(true);
  }, []);

  const flyTo = useCallback((lat: number, lon: number, altitude: number, ms = 1100) => {
    const g = globeRef.current;
    if (!g) return;
    (g.controls() as unknown as { autoRotate: boolean }).autoRotate = false;
    g.pointOfView({ lat, lng: lon, altitude }, reducedMotion() ? 0 : ms);
  }, []);

  /* ------------------------------------------------------------- points */

  useEffect(() => {
    const g = globeRef.current;
    if (!ready || !g || !people.length) return;
    const scene = g.scene();
    if (pointsRef.current) {
      scene.remove(pointsRef.current);
      pointsRef.current.geometry.dispose();
      (pointsRef.current.material as THREE.Material).dispose();
      pointsRef.current = null;
    }
    const n = people.length;
    const positions = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const years = new Float32Array(n);
    const cats = new Float32Array(n);
    const col = new THREE.Color();
    people.forEach((p, i) => {
      const alt = 0.006 + (Math.min(p.score, 400) / 400) * 0.02;
      const { x, y, z } = g.getCoords(p.lat, p.lon, alt);
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      col.set(categoryColor(primaryCategory(p)));
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
      sizes[i] = 1.15 + Math.log2(p.score + 1) * 0.34;
      years[i] = p.year;
      cats[i] = CAT_INDEX[primaryCategory(p)];
    });
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geom.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute("aYear", new THREE.BufferAttribute(years, 1));
    geom.setAttribute("aCat", new THREE.BufferAttribute(cats, 1));

    const state = useStore.getState();
    const mask = CATEGORIES.reduce((m, c, i) => m | (state.active[c.id] ? 1 << i : 0), 0);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uYear: { value: state.year },
        uMask: { value: mask },
        uScale: { value: 330 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geom, material);
    points.frustumCulled = false;
    scene.add(points);
    pointsRef.current = points;
  }, [ready, people]);

  useEffect(() => {
    const mat = pointsRef.current?.material as THREE.ShaderMaterial | undefined;
    if (mat) mat.uniforms.uYear.value = year;
    setHover(null);
  }, [year]);

  useEffect(() => {
    const mat = pointsRef.current?.material as THREE.ShaderMaterial | undefined;
    if (!mat) return;
    const mask = CATEGORIES.reduce((m, c, i) => m | (active[c.id] ? 1 << i : 0), 0);
    mat.uniforms.uMask.value = mask;
    setHover(null);
  }, [active]);

  /* -------------------------------------------------------- interaction */

  const pick = useCallback((clientX: number, clientY: number): Person | null => {
    const g = globeRef.current;
    const pts = pointsRef.current;
    if (!g || !pts) return null;
    const el = g.renderer().domElement;
    const rect = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycasterRef.current.setFromCamera(ndc, g.camera());
    const hits = raycasterRef.current.intersectObject(pts, false);
    for (const hit of hits) {
      const person = peopleRef.current[hit.index ?? -1];
      if (person && visibleRef.current(person)) return person;
    }
    return null;
  }, []);

  useEffect(() => {
    const g = globeRef.current;
    if (!ready || !g) return;
    const el = g.renderer().domElement;
    raycasterRef.current.params.Points = { threshold: 1.2 };
    let raf = 0;
    let pending: PointerEvent | null = null;

    const update = () => {
      raf = 0;
      if (!pending) return;
      const found = pick(pending.clientX, pending.clientY);
      if (found) {
        setHover({ person: found, x: pending.clientX, y: pending.clientY });
        el.style.cursor = "pointer";
      } else {
        setHover(null);
        el.style.cursor = "grab";
      }
    };
    const onMove = (e: PointerEvent) => {
      pending = e;
      if (!raf) raf = requestAnimationFrame(update);
    };
    const onLeave = () => {
      setHover(null);
      el.style.cursor = "grab";
    };
    const onClick = (e: MouseEvent) => {
      const found = pick(e.clientX, e.clientY);
      if (found) useStore.getState().selectPerson(found);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("click", onClick);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("click", onClick);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ready, pick]);

  /* ------------------------------------------------------- texture sharpness */

  // The globe material is not exposed on the ref, so find the loaded texture
  // in the scene once it exists and give it max anisotropy + full mipmaps.
  useEffect(() => {
    const g = globeRef.current;
    if (!ready || !g) return;
    const maxAniso = g.renderer().capabilities.getMaxAnisotropy();
    let tries = 0;
    const id = window.setInterval(() => {
      tries++;
      let found = false;
      g.scene().traverse((obj) => {
        const mat = (obj as THREE.Mesh).material as THREE.MeshPhongMaterial | undefined;
        const map = mat?.map;
        if (!map || !map.image) return;
        const src = String((map.image as HTMLImageElement).src ?? "");
        if (!src.includes("earth-night")) return;
        found = true;
        for (const tex of [map, mat?.bumpMap]) {
          if (tex && tex.anisotropy !== maxAniso) {
            tex.anisotropy = maxAniso;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.needsUpdate = true;
          }
        }
      });
      if (found || tries > 60) window.clearInterval(id);
    }, 250);
    return () => window.clearInterval(id);
  }, [ready]);

  /* ------------------------------------------------------------ camera */

  useEffect(() => {
    if (!ready || !selectedPerson) return;
    flyTo(selectedPerson.lat, selectedPerson.lon, 0.45);
  }, [ready, selectedPerson, flyTo]);

  useEffect(() => {
    if (!ready || !selectedCountry) return;
    const stats = countryStats.get(selectedCountry);
    if (stats) flyTo(stats.lat, stats.lon, 0.8);
  }, [ready, selectedCountry, countryStats, flyTo]);

  useEffect(() => {
    if (!ready || !resetSignal) return;
    flyTo(18, 8, 2.4, 900);
  }, [ready, resetSignal, flyTo]);

  /* ---------------------------------------------------------- polygons */

  const capColor = useCallback(
    (d: object) => {
      const name = (d as CountryFeature).properties.name;
      if (name === selectedCountry) return "rgba(233,227,213,0.16)";
      if (name === hoveredCountry) return "rgba(233,227,213,0.1)";
      return "rgba(110,150,185,0.05)";
    },
    [selectedCountry, hoveredCountry],
  );

  const strokeColor = useCallback(
    (d: object) => {
      const name = (d as CountryFeature).properties.name;
      if (name === selectedCountry) return "rgba(233,227,213,0.65)";
      if (name === hoveredCountry) return "rgba(233,227,213,0.35)";
      return "rgba(233,227,213,0.14)";
    },
    [selectedCountry, hoveredCountry],
  );

  const countryTip = useCallback(
    (d: object) => {
      const name = (d as CountryFeature).properties.name;
      const stats = countryStats.get(name);
      const sub = stats ? stats.count + " lives in the atlas" : "No lives recorded yet";
      return '<div class="globe-tip"><strong>' + name + "</strong><span>" + sub + "</span></div>";
    },
    [countryStats],
  );

  const tipStyle = hover
    ? {
        left: Math.min(hover.x + 16, window.innerWidth - 250),
        top: Math.min(hover.y + 18, window.innerHeight - 90),
      }
    : undefined;

  return (
    <div className="globe-holder">
      <Globe
        ref={globeRef}
        width={size.width}
        height={size.height}
        backgroundColor="#050810"
        backgroundImageUrl={BASE + "textures/night-sky.png"}
        globeImageUrl={BASE + "textures/earth-night.jpg"}
        bumpImageUrl={BASE + "textures/earth-topology.png"}
        showAtmosphere
        atmosphereColor="#6f9fbe"
        atmosphereAltitude={0.18}
        polygonsData={countries}
        polygonAltitude={0.004}
        polygonCapColor={capColor}
        polygonSideColor={() => "rgba(0,0,0,0)"}
        polygonStrokeColor={strokeColor}
        polygonLabel={countryTip}
        onPolygonHover={(poly) =>
          setHoveredCountry(poly ? (poly as CountryFeature).properties.name : null)
        }
        onPolygonClick={(poly) => {
          if (poly) selectCountry((poly as CountryFeature).properties.name);
        }}
        onGlobeReady={handleReady}
        animateIn={false}
        arcsData={arcs}
        arcStartLat={(d: object) => (d as { startLat: number }).startLat}
        arcStartLng={(d: object) => (d as { startLng: number }).startLng}
        arcEndLat={(d: object) => (d as { endLat: number }).endLat}
        arcEndLng={(d: object) => (d as { endLng: number }).endLng}
        arcColor={(d: object) => {
          const c = (d as { color: string }).color;
          return [c + "18", c + "bb"];
        }}
        arcStroke={0.35}
        arcAltitudeAutoScale={0.35}
        arcDashLength={1}
        arcDashGap={0}
      />
      {hover && (
        <div className="point-tip" style={tipStyle}>
          <span
            className="point-tip-cat"
            style={{ color: categoryColor(primaryCategory(hover.person)) }}
          >
            {CATEGORY_BY_ID[primaryCategory(hover.person)].short}
          </span>
          <strong>{hover.person.name}</strong>
          <span>
            {formatYear(hover.person.year)} · {hover.person.country}
          </span>
        </div>
      )}
    </div>
  );
}
