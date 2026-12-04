'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { EvaluatedGeoPoint } from '@/lib/detector';

interface GeoMapProps {
  points: EvaluatedGeoPoint[];
  currentIndex: number;
  followLive: boolean;
  fitTrigger: number;
}

export default function GeoMap({
  points,
  currentIndex,
  followLive,
  fitTrigger,
}: GeoMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const trackLayerRef = useRef<L.LayerGroup | null>(null);
  const currentMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [55.751244, 37.618423],
      zoom: 13,
      attributionControl: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    const trackLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    trackLayerRef.current = trackLayer;

    return () => {
      map.remove();
      mapRef.current = null;
      trackLayerRef.current = null;
      currentMarkerRef.current = null;
      accuracyCircleRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || points.length === 0) return;

    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lon] as [number, number]));
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    }
  }, [fitTrigger, points]);

  useEffect(() => {
    const map = mapRef.current;
    const trackLayer = trackLayerRef.current;
    if (!map || !trackLayer) return;

    trackLayer.clearLayers();

    if (points.length === 0) {
      if (currentMarkerRef.current) {
        currentMarkerRef.current.remove();
        currentMarkerRef.current = null;
      }
      if (accuracyCircleRef.current) {
        accuracyCircleRef.current.remove();
        accuracyCircleRef.current = null;
      }
      return;
    }

    let currentSegment: [number, number][] = [];
    const segments: [number, number][][] = [];
    const gapLines: [[number, number], [number, number]][] = [];

    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (pt.is_after_gap && i > 0) {
        if (currentSegment.length > 0) {
          segments.push(currentSegment);
          currentSegment = [];
        }
        const prevPt = points[i - 1];
        gapLines.push([
          [prevPt.lat, prevPt.lon],
          [pt.lat, pt.lon],
        ]);
      }
      currentSegment.push([pt.lat, pt.lon]);

      if (pt.point_type === 'static') {
        const timeStr = new Date(pt.edit_date * 1000).toLocaleTimeString();
        const staticPin = L.marker([pt.lat, pt.lon], {
          icon: L.divIcon({
            className: 'custom-static-pin',
            html: '📍',
            iconSize: [24, 24],
          }),
        }).bindPopup(
          `<b>Статический пин</b><br>Правка #${pt.edit_number}<br>Время: ${timeStr}`
        );
        trackLayer.addLayer(staticPin);
      }
    }

    if (currentSegment.length > 0) {
      segments.push(currentSegment);
    }

    segments.forEach((seg) => {
      L.polyline(seg, {
        color: '#3b82f6',
        weight: 4,
        opacity: 0.85,
      }).addTo(trackLayer);
    });

    gapLines.forEach((gLine) => {
      L.polyline(gLine, {
        color: '#94a3b8',
        weight: 2,
        dashArray: '6, 8',
        opacity: 0.7,
      }).addTo(trackLayer);
    });

    const activePt = points[currentIndex] || points[points.length - 1];
    if (activePt) {
      const headingDeg = activePt.heading ?? 0;
      const markerHtml = `<div class="custom-heading-pin" style="transform: rotate(${headingDeg}deg);">▲</div>`;

      const icon = L.divIcon({
        className: '',
        html: markerHtml,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      if (currentMarkerRef.current) {
        currentMarkerRef.current.setLatLng([activePt.lat, activePt.lon]);
        currentMarkerRef.current.setIcon(icon);
      } else {
        currentMarkerRef.current = L.marker([activePt.lat, activePt.lon], {
          icon,
        }).addTo(map);
      }

      const acc = activePt.accuracy ?? 15;
      if (accuracyCircleRef.current) {
        accuracyCircleRef.current.setLatLng([activePt.lat, activePt.lon]);
        accuracyCircleRef.current.setRadius(acc);
      } else {
        accuracyCircleRef.current = L.circle([activePt.lat, activePt.lon], {
          radius: acc,
          color: '#38bdf8',
          fillColor: '#38bdf8',
          fillOpacity: 0.15,
          weight: 1,
        }).addTo(map);
      }

      if (followLive) {
        map.panTo([activePt.lat, activePt.lon]);
      }
    }
  }, [points, currentIndex, followLive]);

  return (
    <div
      ref={containerRef}
      className="h-[480px] w-full rounded-lg border border-[#374151] bg-[#1f2937] z-[1]"
    />
  );
}
