import { useCallback, useEffect, useRef, useState } from "react";
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import type { MapMouseEvent } from "@vis.gl/react-google-maps";
import { LocateFixed, Loader2, MapPin, Navigation } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_ACCRA_MAP_CENTER,
  formatCoordinatesLabel,
} from "@/utils/onlineAttendance";

export interface SelectedLocationValue {
  residentialAddress: string;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
}

interface LocationPinpointPickerProps {
  value: SelectedLocationValue;
  onChange: (next: SelectedLocationValue) => void;
}

interface MapInnerProps {
  value: SelectedLocationValue;
  onChange: (next: SelectedLocationValue) => void;
  onStatusError: (msg: string | null) => void;
}

function PinpointMapInner({ value, onChange, onStatusError }: MapInnerProps) {
  const map = useMap();
  const placesLib = useMapsLibrary("places");
  const geocodingLib = useMapsLibrary("geocoding");
  const loadingStatus = useApiLoadingStatus();

  const autocompleteHostRef = useRef<HTMLDivElement | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const geocodeSeqRef = useRef(0);
  const lastGeocodeKeyRef = useRef<string | null>(null);

  const [isLocating, setIsLocating] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);

  onChangeRef.current = onChange;
  valueRef.current = value;

  useEffect(() => {
    if (
      loadingStatus === APILoadingStatus.FAILED ||
      loadingStatus === APILoadingStatus.AUTH_FAILURE
    ) {
      onStatusError(
        "Interactive map unavailable right now. Please type your residential address manually.",
      );
    }
  }, [loadingStatus, onStatusError]);

  const reverseGeocodeCoordinates = useCallback(
    async (lat: number, lng: number, force = false) => {
      const coordKey = `${lat.toFixed(6)},${lng.toFixed(6)}`;
      if (!force && lastGeocodeKeyRef.current === coordKey) return;
      lastGeocodeKeyRef.current = coordKey;

      if (!geocodingLib) {
        onChangeRef.current({
          residentialAddress:
            valueRef.current.residentialAddress.trim() ||
            `Pinned location (${coordKey})`,
          latitude: lat,
          longitude: lng,
          placeId: valueRef.current.placeId,
        });
        return;
      }

      const seq = ++geocodeSeqRef.current;
      setIsGeocoding(true);
      try {
        const geocoder = new geocodingLib.Geocoder();
        const response = await geocoder.geocode({ location: { lat, lng } });
        if (seq !== geocodeSeqRef.current) return;

        const firstResult = response.results?.[0];
        const formatted = firstResult?.formatted_address?.trim();
        onChangeRef.current({
          residentialAddress:
            formatted ||
            valueRef.current.residentialAddress.trim() ||
            `Pinned location (${coordKey})`,
          latitude: lat,
          longitude: lng,
          placeId: firstResult?.place_id ?? null,
        });
        onStatusError(null);
      } catch {
        if (seq !== geocodeSeqRef.current) return;
        onChangeRef.current({
          residentialAddress:
            valueRef.current.residentialAddress.trim() ||
            `Pinned location (${coordKey})`,
          latitude: lat,
          longitude: lng,
          placeId: null,
        });
      } finally {
        if (seq === geocodeSeqRef.current) {
          setIsGeocoding(false);
        }
      }
    },
    [geocodingLib, onStatusError],
  );

  // Imperatively mount PlaceAutocompleteElement to preserve complex web component objects
  useEffect(() => {
    const host = autocompleteHostRef.current;
    if (!host || !placesLib) return;

    const PlaceAutocompleteCtor = (
      placesLib as unknown as {
        PlaceAutocompleteElement?: new (opts?: Record<string, unknown>) => HTMLElement;
      }
    ).PlaceAutocompleteElement;

    if (!PlaceAutocompleteCtor) return;

    const element = new PlaceAutocompleteCtor();
    element.className = "w-full block";
    element.setAttribute("placeholder", "Search street, neighborhood, or landmark...");
    host.innerHTML = "";
    host.appendChild(element);

    const handlePlaceSelect = async (event: Event) => {
      try {
        const selectEvent = event as Event & {
          placePrediction?: {
            toPlace: () => google.maps.places.Place;
          };
        };
        const place = selectEvent.placePrediction?.toPlace();
        if (!place) return;

        await place.fetchFields({
          fields: ["location", "viewport", "displayName", "formattedAddress", "id"],
        });

        const loc = place.location;
        if (!loc) return;

        const lat = loc.lat();
        const lng = loc.lng();
        const addressText =
          place.formattedAddress ||
          place.displayName ||
          valueRef.current.residentialAddress ||
          `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

        onChangeRef.current({
          residentialAddress: addressText,
          latitude: lat,
          longitude: lng,
          placeId: place.id ?? null,
        });

        if (map) {
          if (place.viewport) {
            map.fitBounds(place.viewport);
          } else {
            map.panTo({ lat, lng });
            map.setZoom(16);
          }
        }
        onStatusError(null);
      } catch {
        onStatusError("Could not read selected place details. You can edit the address manually.");
      }
    };

    element.addEventListener("gmp-select", handlePlaceSelect);
    return () => {
      element.removeEventListener("gmp-select", handlePlaceSelect);
      if (host.contains(element)) {
        host.removeChild(element);
      }
    };
  }, [placesLib, map, onStatusError]);

  const handleMapClick = useCallback(
    (ev: MapMouseEvent) => {
      const latLng = ev.detail.latLng;
      if (!latLng) return;
      const { lat, lng } = latLng;
      onChangeRef.current({
        ...valueRef.current,
        latitude: lat,
        longitude: lng,
      });
      if (map) {
        map.panTo({ lat, lng });
      }
      void reverseGeocodeCoordinates(lat, lng, true);
    },
    [map, reverseGeocodeCoordinates],
  );

  const handleMarkerDragEnd = useCallback(
    (ev: google.maps.MapMouseEvent) => {
      const latLng = ev.latLng;
      if (!latLng) return;
      const lat = latLng.lat();
      const lng = latLng.lng();
      onChangeRef.current({
        ...valueRef.current,
        latitude: lat,
        longitude: lng,
      });
      void reverseGeocodeCoordinates(lat, lng, true);
    },
    [reverseGeocodeCoordinates],
  );

  const handleUseMyLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      onStatusError("Geolocation is not supported by your browser. Click the map to drop your pin.");
      return;
    }

    setIsLocating(true);
    onStatusError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        onChangeRef.current({
          ...valueRef.current,
          latitude: lat,
          longitude: lng,
        });
        if (map) {
          map.panTo({ lat, lng });
          map.setZoom(17);
        }
        setIsLocating(false);
        void reverseGeocodeCoordinates(lat, lng, true);
      },
      (err) => {
        setIsLocating(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Search or click the map to pinpoint your address."
            : "Could not detect GPS location. Click or drag the map pin instead.";
        onStatusError(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  const markerPosition =
    value.latitude !== null && value.longitude !== null
      ? { lat: value.latitude, lng: value.longitude }
      : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
        <div
          ref={autocompleteHostRef}
          className="flex-1 min-w-0 rounded-xl border border-border/70 bg-background/80 px-2 py-1 text-sm [&>gmp-place-autocomplete]:w-full"
          aria-label="Search residential location on Google Maps"
        />
        <Button
          type="button"
          variant="outline"
          onClick={handleUseMyLocation}
          disabled={isLocating}
          className="h-11 rounded-xl border-gold/40 text-gold hover:bg-gold/10 hover:text-gold-light gap-2 whitespace-nowrap shrink-0"
        >
          {isLocating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <LocateFixed className="h-4 w-4" />
          )}
          <span>{isLocating ? "Locating..." : "Pin My GPS Location"}</span>
        </Button>
      </div>

      <div className="h-[280px] sm:h-[320px] w-full rounded-2xl overflow-hidden border border-border/60 bg-zinc-950 relative">
        <GoogleMap
          className="w-full h-full"
          defaultCenter={markerPosition ?? DEFAULT_ACCRA_MAP_CENTER}
          defaultZoom={markerPosition ? 16 : 12}
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
          gestureHandling="greedy"
          clickableIcons={false}
          onClick={handleMapClick}
        >
          {markerPosition && (
            <AdvancedMarker
              position={markerPosition}
              draggable
              onDragEnd={handleMarkerDragEnd}
              title="Selected Residential Location"
            >
              <Pin
                background="#d4af37"
                borderColor="#09090b"
                glyphColor="#09090b"
              />
            </AdvancedMarker>
          )}
        </GoogleMap>

        {isGeocoding && (
          <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-full bg-zinc-950/90 border border-gold/30 px-3 py-1.5 text-xs text-gold shadow-lg">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Resolving street address...</span>
          </div>
        )}
      </div>

      <p className="text-xs text-muted-foreground font-body flex items-center gap-1.5">
        <Navigation className="h-3.5 w-3.5 text-gold shrink-0" />
        <span>
          Search above, tap anywhere on the map, or drag the gold pin to auto-fill your residential address.
        </span>
      </p>
    </div>
  );
}

export const LocationPinpointPicker = ({
  value,
  onChange,
}: LocationPinpointPickerProps) => {
  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  const coordLabel = formatCoordinatesLabel(value.latitude, value.longitude);

  return (
    <div className="space-y-3 rounded-2xl border border-border/50 bg-background/35 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label
          htmlFor="online-residential-address"
          className="text-sm font-semibold text-foreground flex items-center gap-1.5"
        >
          <MapPin className="h-4 w-4 text-gold" />
          Residential Address <span className="text-destructive">*</span>
        </Label>
        {coordLabel && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300">
            Pinned: {coordLabel}
          </span>
        )}
      </div>

      <Input
        id="online-residential-address"
        placeholder="Pinpoint on map below or enter your house no., street, city"
        value={value.residentialAddress}
        onChange={(e) =>
          onChange({
            ...value,
            residentialAddress: e.target.value,
          })
        }
        required
        className="h-11 bg-background/80 border-border/70 focus-visible:ring-gold"
      />

      {mapsApiKey ? (
        <APIProvider
          apiKey={mapsApiKey}
          libraries={["places", "geocoding"]}
          language="en"
          region="GH"
        >
          <PinpointMapInner
            value={value}
            onChange={onChange}
            onStatusError={setMapNotice}
          />
        </APIProvider>
      ) : (
        <p className="text-xs text-muted-foreground font-body">
          Interactive Google Maps pinpointing will activate automatically once configured; enter your residential address directly above.
        </p>
      )}

      {mapNotice && (
        <p role="status" className="text-xs text-amber-300 font-body">
          {mapNotice}
        </p>
      )}
    </div>
  );
};

export default LocationPinpointPicker;
