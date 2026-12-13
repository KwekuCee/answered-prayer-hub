/// <reference types="google.maps" />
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
import { LocateFixed, Loader2, Map as MapIcon, MapPin, Navigation, Search, X } from "lucide-react";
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

interface LocationSuggestionItem {
  id: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  prediction: google.maps.places.PlacePrediction;
}

interface PinpointLocationInnerProps {
  value: SelectedLocationValue;
  onChange: (next: SelectedLocationValue) => void;
  onStatusError: (msg: string | null) => void;
  isMapOpen: boolean;
  setIsMapOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

function isMapsQuotaOrAuthError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : JSON.stringify(err ?? "");
  return /RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|quota|429|REQUEST_DENIED|AUTH_FAILURE/i.test(
    message,
  );
}

function PinpointLocationInner({
  value,
  onChange,
  onStatusError,
  isMapOpen,
  setIsMapOpen,
}: PinpointLocationInnerProps) {
  const map = useMap();
  const placesLib = useMapsLibrary("places");
  const geocodingLib = useMapsLibrary("geocoding");
  const loadingStatus = useApiLoadingStatus();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const geocodeSeqRef = useRef(0);
  const suggestSeqRef = useRef(0);
  const lastSearchedQueryRef = useRef<string>("");
  const lastGeocodeKeyRef = useRef<string | null>(null);
  const skipNextSuggestRef = useRef(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  const [suggestions, setSuggestions] = useState<LocationSuggestionItem[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [mapFallbackHint, setMapFallbackHint] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [isResolvingPlace, setIsResolvingPlace] = useState(false);

  onChangeRef.current = onChange;
  valueRef.current = value;

  useEffect(() => {
    if (
      loadingStatus === APILoadingStatus.FAILED ||
      loadingStatus === APILoadingStatus.AUTH_FAILURE
    ) {
      if (loadingStatus === APILoadingStatus.AUTH_FAILURE) {
        window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
      }
      onStatusError(
        "Interactive map and location suggestions are temporarily unavailable. Please enter your residential address manually.",
      );
    }
  }, [loadingStatus, onStatusError]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Debounced live location suggestions via AutocompleteSuggestion API
  useEffect(() => {
    const query = value.residentialAddress.trim();

    if (skipNextSuggestRef.current) {
      skipNextSuggestRef.current = false;
      lastSearchedQueryRef.current = query;
      return;
    }

    if (!placesLib || query.length < 2) {
      lastSearchedQueryRef.current = "";
      setSuggestions([]);
      setIsSearching(false);
      setHasSearched(false);
      setActiveIndex(-1);
      if (query.length < 2) {
        setDropdownOpen(false);
      }
      return;
    }

    if (lastSearchedQueryRef.current === query) {
      return;
    }

    let cancelled = false;
    const seq = ++suggestSeqRef.current;

    const timer = window.setTimeout(async () => {
      lastSearchedQueryRef.current = query;
      setIsSearching(true);
      try {
        if (!sessionTokenRef.current && placesLib.AutocompleteSessionToken) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }

        const request: google.maps.places.AutocompleteRequest = {
          input: query,
          region: "gh",
          language: "en",
          internalUsageAttributionIds: ["gmp_mcp_codeassist_v1_aistudio"],
          ...(sessionTokenRef.current
            ? { sessionToken: sessionTokenRef.current }
            : {}),
        };

        const response =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(
            request,
          );

        if (cancelled || seq !== suggestSeqRef.current) return;

        const items: LocationSuggestionItem[] = [];
        for (const item of response?.suggestions ?? []) {
          const prediction = item.placePrediction;
          if (!prediction) continue;
          const mainText =
            prediction.mainText?.text || prediction.text?.text || "";
          const secondaryText = prediction.secondaryText?.text || "";
          const fullText =
            prediction.text?.text ||
            [mainText, secondaryText].filter(Boolean).join(", ");

          if (!fullText) continue;
          items.push({
            id: prediction.placeId || fullText,
            mainText: mainText || fullText,
            secondaryText,
            fullText,
            prediction,
          });
        }

        setSuggestions(items);
        setHasSearched(true);
        setActiveIndex(-1);
        setDropdownOpen(true);
        onStatusError(null);

        if (items.length === 0 && query.length >= 4) {
          setMapFallbackHint(
            "No exact location match found in suggestions — click or drag the gold pin on the map below to set your address.",
          );
          setIsMapOpen(true);
        } else if (items.length > 0) {
          setMapFallbackHint(null);
        }
      } catch (err) {
        if (cancelled || seq !== suggestSeqRef.current) return;
        if (isMapsQuotaOrAuthError(err)) {
          window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
          onStatusError(
            "Location suggestions hit the Google Maps limit. You can still type your address manually or pick on the map.",
          );
        } else {
          setSuggestions([]);
          setHasSearched(true);
          setDropdownOpen(true);
        }
      } finally {
        if (!cancelled && seq === suggestSeqRef.current) {
          setIsSearching(false);
        }
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value.residentialAddress, placesLib, onStatusError, setIsMapOpen]);

  const reverseGeocodeCoordinates = useCallback(
    async (lat: number, lng: number, force = false) => {
      const coordKey = `${lat.toFixed(6)},${lng.toFixed(6)}`;
      if (!force && lastGeocodeKeyRef.current === coordKey) return;
      lastGeocodeKeyRef.current = coordKey;

      if (!geocodingLib) {
        skipNextSuggestRef.current = true;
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
        skipNextSuggestRef.current = true;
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
      } catch (err) {
        if (seq !== geocodeSeqRef.current) return;
        if (isMapsQuotaOrAuthError(err)) {
          window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
        }
        skipNextSuggestRef.current = true;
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

  const handleSelectSuggestion = async (item: LocationSuggestionItem) => {
    setDropdownOpen(false);
    setActiveIndex(-1);
    setMapFallbackHint(null);
    setIsResolvingPlace(true);

    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({
        fields: ["location", "viewport", "displayName", "formattedAddress", "id"],
      });

      const loc = place.location;
      const lat = loc ? loc.lat() : valueRef.current.latitude;
      const lng = loc ? loc.lng() : valueRef.current.longitude;
      const addressText =
        place.formattedAddress ||
        item.fullText ||
        place.displayName ||
        valueRef.current.residentialAddress;

      skipNextSuggestRef.current = true;
      onChangeRef.current({
        residentialAddress: addressText,
        latitude: lat ?? null,
        longitude: lng ?? null,
        placeId: place.id ?? item.id ?? null,
      });

      if (placesLib?.AutocompleteSessionToken) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      } else {
        sessionTokenRef.current = null;
      }

      if (map && lat !== null && lng !== null) {
        if (place.viewport) {
          map.fitBounds(place.viewport);
        } else {
          map.panTo({ lat, lng });
          map.setZoom(16);
        }
      }
      onStatusError(null);
    } catch (err) {
      if (isMapsQuotaOrAuthError(err)) {
        window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
      }
      skipNextSuggestRef.current = true;
      onChangeRef.current({
        ...valueRef.current,
        residentialAddress: item.fullText,
        placeId: item.id ?? null,
      });
    } finally {
      setIsResolvingPlace(false);
    }
  };

  const handleOpenMapFallback = () => {
    setDropdownOpen(false);
    setMapFallbackHint(
      "Tap anywhere on the map, drag the gold pin, or use GPS to pinpoint your exact location.",
    );
    setIsMapOpen(true);
  };

  const handleMapClick = useCallback(
    (ev: MapMouseEvent) => {
      const latLng = ev.detail.latLng;
      if (!latLng) return;
      const { lat, lng } = latLng;
      skipNextSuggestRef.current = true;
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
      skipNextSuggestRef.current = true;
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
        skipNextSuggestRef.current = true;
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
            ? "Location permission denied. Click or drag the map pin to choose your location."
            : "Could not detect GPS location. Click or drag the map pin instead.";
        onStatusError(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen && (e.key === "ArrowDown" || e.key === "ArrowUp") && suggestions.length > 0) {
      setDropdownOpen(true);
      return;
    }
    if (!dropdownOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1 < suggestions.length ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 >= 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === "Enter" && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      void handleSelectSuggestion(suggestions[activeIndex]);
    } else if (e.key === "Escape") {
      setDropdownOpen(false);
    }
  };

  const markerPosition =
    value.latitude !== null && value.longitude !== null
      ? { lat: value.latitude, lng: value.longitude }
      : null;

  return (
    <div ref={containerRef} className="space-y-3">
      <div className="relative flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-start">
        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            id="online-residential-address"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={dropdownOpen}
            aria-controls="online-address-suggestions"
            autoComplete="off"
            placeholder="Start typing your street, area, or city (e.g. Korle Bu, Dansoman)..."
            value={value.residentialAddress}
            onFocus={() => {
              if (value.residentialAddress.trim().length >= 2 && (suggestions.length > 0 || hasSearched)) {
                setDropdownOpen(true);
              }
            }}
            onKeyDown={handleInputKeyDown}
            onChange={(e) => {
              const nextAddress = e.target.value;
              onChangeRef.current({
                ...valueRef.current,
                residentialAddress: nextAddress,
                ...(nextAddress.trim() === ""
                  ? { latitude: null, longitude: null, placeId: null }
                  : { placeId: null }),
              });
              if (nextAddress.trim().length >= 2) {
                setDropdownOpen(true);
              }
            }}
            required
            className="h-11 pl-9 pr-9 bg-background/80 border-border/70 focus-visible:ring-gold"
          />
          {(isSearching || isResolvingPlace) && (
            <Loader2
              aria-label="Searching locations"
              className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-gold"
            />
          )}

          {dropdownOpen && value.residentialAddress.trim().length >= 2 && (
            <div
              id="online-address-suggestions"
              role="listbox"
              aria-label="Location suggestions"
              className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl border border-gold/40 bg-zinc-950 shadow-2xl"
            >
              {isSearching && suggestions.length === 0 ? (
                <div className="flex items-center gap-2 px-3.5 py-3 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-gold" />
                  <span>Searching matching locations...</span>
                </div>
              ) : suggestions.length > 0 ? (
                <div className="max-h-60 overflow-y-auto divide-y divide-border/30">
                  {suggestions.map((item, idx) => (
                    <button
                      key={`${item.id}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={idx === activeIndex}
                      onMouseDown={(e) => {
                        // Prevent input blur before selection fires
                        e.preventDefault();
                        void handleSelectSuggestion(item);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 transition-colors ${
                        idx === activeIndex
                          ? "bg-gold/15 text-foreground"
                          : "hover:bg-zinc-900 text-foreground"
                      }`}
                    >
                      <MapPin className="h-4 w-4 text-gold shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{item.mainText}</p>
                        {item.secondaryText && (
                          <p className="text-xs text-muted-foreground truncate">
                            {item.secondaryText}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              ) : hasSearched ? (
                <div className="px-3.5 py-2.5 text-xs text-muted-foreground">
                  No matching locations found for "{value.residentialAddress.trim()}".
                </div>
              ) : null}

              <div className="border-t border-border/50 bg-zinc-900/90 p-2">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleOpenMapFallback();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-gold hover:bg-gold/10 transition-colors"
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  <span>Can&apos;t find your location? Open Map to Pick</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDropdownOpen(false);
            setMapFallbackHint(null);
            setIsMapOpen((prev) => !prev);
          }}
          className="h-11 rounded-xl border-gold/40 text-gold hover:bg-gold/10 hover:text-gold-light gap-2 whitespace-nowrap shrink-0"
        >
          {isMapOpen ? (
            <>
              <X className="h-4 w-4" />
              <span>Hide Map</span>
            </>
          ) : (
            <>
              <MapIcon className="h-4 w-4" />
              <span>Pick on Map</span>
            </>
          )}
        </Button>
      </div>

      {!isMapOpen && (
        <p className="text-xs text-muted-foreground font-body">
          Type your area to choose from location suggestions, or click{" "}
          <button
            type="button"
            onClick={handleOpenMapFallback}
            className="text-gold underline hover:text-gold-light font-medium"
          >
            Pick on Map
          </button>{" "}
          if you cannot find your address.
        </p>
      )}

      {isMapOpen && (
        <div className="space-y-3 pt-1 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-gold/90 font-body">
              {mapFallbackHint ||
                "Tap anywhere on the map or drag the gold pin to auto-fill your residential address."}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleUseMyLocation}
              disabled={isLocating}
              className="rounded-xl border-gold/40 text-gold hover:bg-gold/10 hover:text-gold-light gap-1.5 whitespace-nowrap shrink-0"
            >
              {isLocating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LocateFixed className="h-3.5 w-3.5" />
              )}
              <span>{isLocating ? "Locating..." : "Pin My GPS Location"}</span>
            </Button>
          </div>

          <div
            data-testid="location-fallback-map-container"
            className="h-[280px] sm:h-[320px] w-full rounded-2xl overflow-hidden border border-border/60 bg-zinc-950 relative"
          >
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
              Tap anywhere on the map or drag the gold pin to pinpoint your residential address.
            </span>
          </p>
        </div>
      )}
    </div>
  );
}

export const LocationPinpointPicker = ({
  value,
  onChange,
}: LocationPinpointPickerProps) => {
  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  const [isMapOpen, setIsMapOpen] = useState(false);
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

      {mapsApiKey ? (
        <APIProvider
          apiKey={mapsApiKey}
          libraries={["places", "geocoding"]}
          language="en"
          region="GH"
        >
          <PinpointLocationInner
            value={value}
            onChange={onChange}
            onStatusError={setMapNotice}
            isMapOpen={isMapOpen}
            setIsMapOpen={setIsMapOpen}
          />
        </APIProvider>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
            <Input
              id="online-residential-address"
              placeholder="Enter your house no., street, city"
              value={value.residentialAddress}
              onChange={(e) =>
                onChange({
                  ...value,
                  residentialAddress: e.target.value,
                })
              }
              required
              className="h-11 flex-1 bg-background/80 border-border/70 focus-visible:ring-gold"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsMapOpen((prev) => !prev)}
              className="h-11 rounded-xl border-gold/40 text-gold hover:bg-gold/10 hover:text-gold-light gap-2 whitespace-nowrap shrink-0"
            >
              <MapIcon className="h-4 w-4" />
              <span>{isMapOpen ? "Hide Map Info" : "Pick on Map"}</span>
            </Button>
          </div>
          {isMapOpen && (
            <p role="status" className="text-xs text-muted-foreground font-body">
              Interactive Google Maps location suggestions and map pinpointing activate automatically once configured; enter your residential address directly above.
            </p>
          )}
        </div>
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
