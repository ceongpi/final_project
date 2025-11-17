/* global window */
// Trip.js - 여행 경로(Trip)의 지도상 시각화 및 슬라이더 기반 애니메이션 제어 컴포넌트

import React, { useState, useEffect, useCallback, useMemo } from "react";

import DeckGL from "@deck.gl/react";
import { Map } from "react-map-gl";

import { AmbientLight, PointLight, LightingEffect } from "@deck.gl/core";
import { TripsLayer } from "@deck.gl/geo-layers";
import { ScatterplotLayer, ArcLayer } from "@deck.gl/layers";

import Slider from "@mui/material/Slider";
import "../css/trip.css";

/* 
  Light 효과 정의: 지도 위 객체들이 더 입체적으로 보이도록 조명 효과를 지정 
*/
const ambientLight = new AmbientLight({
  color: [255, 255, 255], // 환경광 색상
  intensity: 1.0, // 밝기
});

// PointLight는 특정 위치에서 나오는 조명 효과
const pointLight = new PointLight({
  color: [255, 255, 255],
  intensity: 2.0,
  position: [-74.05, 40.7, 8000], // 위도, 경도, 높이 (대충 아무 데나)
});

// 위의 ambientLight와 pointLight를 합친 조명 효과
const lightingEffect = new LightingEffect({ ambientLight, pointLight });

/*
  material: 3D 객체 표면의 반사/질감 효과 정보
*/
const material = {
  ambient: 0.1,
  diffuse: 0.6,
  shininess: 32,
  specularColor: [60, 64, 70],
};

const material2 = {
  ambient: 0.3,
  diffuse: 0.6,
  shininess: 32,
  specularCol: [60, 64, 70],
};

// theme 스타일 preset
const DEFAULT_THEME = {
  buildingColor: [228, 228, 228],
  buildingColor2: [255, 255, 255],
  trailColor0: [253, 128, 93],
  trailColor1: [23, 184, 190],
  material,
  material2,
  effects: [lightingEffect],
};

const minTime = 0;
const animationSpeed = 0.5;
// 성남은 dark 말고 streets로 보고 싶으면 여기 바꾸면 됨
const mapStyle = "mapbox://styles/mapbox/dark-v11";

// .env 에 있는 토큰 사용
const MAPBOX_TOKEN = process.env.REACT_APP_MAPBOX_TOKEN;

// 한 자리 숫자 시간(분/시) 앞에 0을 붙임 (시계 표기용)
const addZeroFill = (value) => {
  const valueString = value.toString();
  return valueString.length < 2 ? "0" + valueString : valueString;
};

/*
  화면에 표시할 애니메이션 시간(시:분 포맷) 반환
*/
const returnAnimationDisplayTime = (time) => {
  const hour = addZeroFill(parseInt((Math.round(time) / 60) % 24));
  const minute = addZeroFill(Math.round(time) % 60);
  return [hour, minute];
};

/*
  선택한 시각(time)에 유효한 trip만 골라내는 함수 (미사용)
*/
const currData = (data, time) => {
  const arr = [];
  data.forEach((v) => {
    const timestamp = v.timestamp;
    const s_t = timestamp[0];
    const e_t = timestamp[timestamp.length - 1];
    if (s_t <= time && e_t >= time) {
      arr.push(v);
    }
  });
  return arr;
};

/*
  Trip 컴포넌트: 여행(trip) 경로 데이터를 받아, 지도 위에 시간에 따라
  택시가 움직이는 애니메이션을 표시
*/
const Trip = (props) => {
  const [time, setTime] = useState(minTime);
  const [animation] = useState({});
  const trip = props.trip;
  const passengers = props.passengers || [];

  // ✅ 1) trip 데이터로부터 초기 뷰(지도 중심/줌) 자동 계산
  const initialViewState = useMemo(() => {
    // trip 데이터가 없을 때는 성남 대략 중심값
    if (!trip || trip.length === 0) {
      return {
        longitude: 127.16,
        latitude: 37.43,
        zoom: 12,
        pitch: 30,
        bearing: 0,
      };
    }

    // 모든 route 좌표를 펼쳐서 중심 계산
    const allPoints = trip.flatMap((t) => t.route || []);
    if (allPoints.length === 0) {
      return {
        longitude: 127.16,
        latitude: 37.43,
        zoom: 12,
        pitch: 30,
        bearing: 0,
      };
    }

    const lats = allPoints.map((p) => p[1]);
    const lons = allPoints.map((p) => p[0]);
    const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const centerLon = (Math.min(...lons) + Math.max(...lons)) / 2;

    return {
      longitude: centerLon,
      latitude: centerLat,
      zoom: 12, // Plotly에서 쓰던 정도로 맞춤
      pitch: 30,
      bearing: 0,
    };
  }, [trip]);

  // ✅ 2) 데이터 기반 maxTime 계산
  const dataMaxFromTrips = useMemo(() => {
    if (!trip || trip.length === 0) return 0;
    let maxT = 0;
    for (const t of trip) {
      if (t && t.timestamp && t.timestamp.length) {
        const last = t.timestamp[t.timestamp.length - 1];
        if (typeof last === "number" && last > maxT) maxT = last;
      }
    }
    return maxT;
  }, [trip]);

  const dataMaxFromPassengers = useMemo(() => {
    if (!passengers || passengers.length === 0) return 0;
    let maxT = 0;
    for (const p of passengers) {
      if (p && p.timestamp && p.timestamp.length) {
        const last = p.timestamp[p.timestamp.length - 1];
        if (typeof last === "number" && last > maxT) maxT = last;
      }
    }
    return maxT;
  }, [passengers]);

  const maxTime = useMemo(() => {
    const m = Math.max(60, dataMaxFromTrips, dataMaxFromPassengers);
    return Number.isFinite(m) && m > 0 ? m : 60;
  }, [dataMaxFromTrips, dataMaxFromPassengers]);

  // 시간 증가 함수 (데이터 최대 시간 기준으로 순환)
  const returnAnimationTime = useCallback(
    (t) => {
      if (t > maxTime) {
        return minTime;
      }
      return t + 0.01 * animationSpeed;
    },
    [maxTime]
  );

  // 애니메이션 동작 함수
  const animate = useCallback(() => {
    setTime((time) => returnAnimationTime(time));
    animation.id = window.requestAnimationFrame(animate);
  }, [animation, returnAnimationTime]);

  // mount될 때 애니메이션 시작, unmount시 해제
  useEffect(() => {
    animation.id = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(animation.id);
  }, [animation, animate]);

  // 현재 시간에 보일 승객만 필터링
  const visiblePassengers = useMemo(() => {
    if (!passengers || passengers.length === 0) return [];
    return passengers.filter(
      (p) =>
        Array.isArray(p.timestamp) &&
        p.timestamp.length === 2 &&
        p.timestamp[0] <= time &&
        p.timestamp[1] > time
    );
  }, [passengers, time]);

  // 레이어들 정의 (TripsLayer + 승객/목적지 + ArcLayer)
  const layers = [
    new TripsLayer({
      id: "trips",
      data: trip,
      getPath: (d) => d.route,
      getTimestamps: (d) => d.timestamp,
      getColor: [255, 204, 0],
      opacity: 1,
      widthMinPixels: 3,
      rounded: true,
      capRounded: true,
      jointRounded: true,
      trailLength: 0.5,
      currentTime: time,
      shadowEnabled: false,
    }),
    new ScatterplotLayer({
      id: "passengers",
      data: visiblePassengers,
      getPosition: (d) => d.location,
      getFillColor: [255, 255, 255],
      getRadius: 6,
      radiusUnits: "pixels",
      pickable: true,
      updateTriggers: {
        getPosition: [time],
      },
    }),
    new ScatterplotLayer({
      id: "destinations",
      data: (() => {
        if (!trip || trip.length === 0) return [];
        const arr = [];
        for (const t of trip) {
          if (
            !t ||
            !t.route ||
            !t.timestamp ||
            t.route.length < 2 ||
            t.timestamp.length < 2
          )
            continue;
          const drop = t.route[t.route.length - 1];
          const start = t.timestamp.length > 1 ? t.timestamp[1] : t.timestamp[0];
          const end = t.timestamp[t.timestamp.length - 1];
          if (typeof start !== "number" || typeof end !== "number") continue;
          if (time >= start && time <= end) {
            arr.push({ location: drop });
          }
        }
        return arr;
      })(),
      getPosition: (d) => d.location,
      getFillColor: [255, 165, 0],
      getRadius: 5,
      radiusUnits: "pixels",
      pickable: false,
      updateTriggers: {
        getPosition: [time],
      },
    }),
    new ArcLayer({
      id: "match-arcs",
      data: (() => {
        if (!trip || trip.length === 0) return [];
        const arcs = [];
        for (const t of trip) {
          if (
            !t ||
            !t.route ||
            !t.timestamp ||
            t.route.length < 2 ||
            t.timestamp.length < 2
          )
            continue;
          const ts = t.timestamp;
          const rt = t.route;
          const start = ts[0];
          const pickupTime = ts[1];
          if (typeof start !== "number" || typeof pickupTime !== "number")
            continue;
          if (time < start || time > pickupTime) continue;

          // 현재 차량 위치 보간
          let idx = 0;
          for (let k = 0; k < ts.length - 1; k++) {
            if (
              typeof ts[k] === "number" &&
              typeof ts[k + 1] === "number" &&
              ts[k] <= time &&
              time < ts[k + 1]
            ) {
              idx = k;
              break;
            }
            if (time >= ts[ts.length - 1]) idx = ts.length - 2;
          }
          const a = rt[Math.max(0, Math.min(idx, rt.length - 1))];
          const b = rt[Math.max(0, Math.min(idx + 1, rt.length - 1))];
          const t0 = ts[Math.max(0, Math.min(idx, ts.length - 1))];
          const t1 = ts[Math.max(0, Math.min(idx + 1, ts.length - 1))];
          let curr = a;
          if (typeof t0 === "number" && typeof t1 === "number" && t1 > t0) {
            const alpha = Math.max(
              0,
              Math.min(1, (time - t0) / (t1 - t0))
            );
            const x = a[0] + (b[0] - a[0]) * alpha;
            const y = a[1] + (b[1] - a[1]) * alpha;
            curr = [x, y];
          }
          const pickup = rt[1];
          if (Array.isArray(curr) && Array.isArray(pickup)) {
            arcs.push({ source: curr, target: pickup });
          }
        }
        return arcs;
      })(),
      getSourcePosition: (d) => d.source,
      getTargetPosition: (d) => d.target,
      getSourceColor: [255, 255, 255],
      getTargetColor: [255, 255, 255],
      getWidth: 3,
      pickable: false,
      updateTriggers: {
        getSourcePosition: [time],
        getTargetPosition: [time],
      },
    }),
    new ArcLayer({
      id: "occupied-arcs",
      data: (() => {
        if (!trip || trip.length === 0) return [];
        const arcs = [];
        for (const t of trip) {
          if (
            !t ||
            !t.route ||
            !t.timestamp ||
            t.route.length < 2 ||
            t.timestamp.length < 2
          )
            continue;
          const ts = t.timestamp;
          const rt = t.route;
          const pickupTime = ts[1];
          const dropTime = ts[ts.length - 1];
          if (typeof pickupTime !== "number" || typeof dropTime !== "number")
            continue;
          if (time < pickupTime || time > dropTime) continue;

          // 현재 위치 보간
          let idx = 0;
          for (let k = 0; k < ts.length - 1; k++) {
            if (
              typeof ts[k] === "number" &&
              typeof ts[k + 1] === "number" &&
              ts[k] <= time &&
              time < ts[k + 1]
            ) {
              idx = k;
              break;
            }
            if (time >= ts[ts.length - 1]) idx = ts.length - 2;
          }
          const a = rt[Math.max(0, Math.min(idx, rt.length - 1))];
          const b = rt[Math.max(0, Math.min(idx + 1, rt.length - 1))];
          const t0 = ts[Math.max(0, Math.min(idx, ts.length - 1))];
          const t1 = ts[Math.max(0, Math.min(idx + 1, ts.length - 1))];
          let curr = a;
          if (typeof t0 === "number" && typeof t1 === "number" && t1 > t0) {
            const alpha = Math.max(
              0,
              Math.min(1, (time - t0) / (t1 - t0))
            );
            const x = a[0] + (b[0] - a[0]) * alpha;
            const y = a[1] + (b[1] - a[1]) * alpha;
            curr = [x, y];
          }

          const dest = rt[rt.length - 1];
          if (Array.isArray(curr) && Array.isArray(dest)) {
            arcs.push({ source: curr, target: dest });
          }
        }
        return arcs;
      })(),
      getSourcePosition: (d) => d.source,
      getTargetPosition: (d) => d.target,
      getSourceColor: [255, 165, 0],
      getTargetColor: [255, 165, 0],
      getWidth: 1.5,
      pickable: false,
      updateTriggers: {
        getSourcePosition: [time],
        getTargetPosition: [time],
      },
    }),
  ];

  // 슬라이더로 시간 수동 변경
  const SliderChange = (value) => {
    const t = value.target.value;
    setTime(t);
  };

  const [hour, minute] = returnAnimationDisplayTime(time);

  return (
    <div className="trip-container" style={{ position: "relative" }}>
      <DeckGL
        effects={DEFAULT_THEME.effects}
        initialViewState={initialViewState}
        controller={true}
        layers={layers}
      >
        <Map
          mapStyle={mapStyle}
          mapboxAccessToken={MAPBOX_TOKEN}
          preventStyleDiffing={true}
        />
      </DeckGL>

      <h1 className="time">TIME : {`${hour} : ${minute}`}</h1>

      <Slider
        id="slider"
        value={time}
        min={minTime}
        max={maxTime}
        onChange={SliderChange}
        track="inverted"
      />
    </div>
  );
};

export default Trip;
