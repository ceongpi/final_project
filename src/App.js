import "mapbox-gl/dist/mapbox-gl.css";
import React, { useMemo } from "react";

import Trip from "./components/Trip";
import simulation from "./simulation.json";
import "./css/app.css";

const App = () => {
  const frames = simulation.frames || [];

  // frames -> Trip.js에서 사용하는 trip 배열로 변환
  // 각 trip = 택시가 idle이 아닌 구간 하나 (picking/occupied)
  const trip = useMemo(() => {
    const trips = [];
    const taxiStates = new Map(); // vehicle_id -> { currentTrip, lastStatus }

    frames.forEach((frame, frameIdx) => {
      const t = frameIdx; // 시간 단위: 프레임 인덱스 (0,1,2,...)
      frame.taxis.forEach((tx) => {
        const id = tx.vehicle_id;
        const status = tx.status; // "idle", "picking", "occupied"
        const lonLat = [tx.lon, tx.lat];

        let state = taxiStates.get(id);
        if (!state) {
          state = { currentTrip: null, lastStatus: status };
          taxiStates.set(id, state);
        }

        // 현재 trip이 진행 중이면 좌표를 계속 쌓는다
        if (state.currentTrip) {
          state.currentTrip.route.push(lonLat);
          state.currentTrip.timestamp.push(t);
        }

        // idle 상태에서 picking/occupied로 바뀌는 순간 → 새 trip 시작
        if (!state.currentTrip && (status === "picking" || status === "occupied")) {
          const newTrip = {
            route: [lonLat],
            timestamp: [t],
          };
          state.currentTrip = newTrip;
          trips.push(newTrip);
        }

        // 진행 중이던 trip이 idle로 돌아오면 → trip 종료
        if (state.currentTrip && status === "idle") {
          state.currentTrip = null;
        }

        state.lastStatus = status;
      });
    });

    return trips;
  }, [frames]);

  return (
    <div className="container">
      <Trip trip={trip} passengers={[]} />
    </div>
  );
};

export default App;
