// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const mapsMocks = vi.hoisted(() => {
  const fetchAutocompleteSuggestions = vi.fn();
  const fetchFields = vi.fn();
  const geocode = vi.fn();
  const panTo = vi.fn();
  const setZoom = vi.fn();
  const fitBounds = vi.fn();

  class MockAutocompleteSessionToken {}
  class MockGeocoder {
    geocode = geocode;
  }

  return {
    fetchAutocompleteSuggestions,
    fetchFields,
    geocode,
    panTo,
    setZoom,
    fitBounds,
    MockAutocompleteSessionToken,
    MockGeocoder,
  };
});

vi.mock("@vis.gl/react-google-maps", () => {
  const APILoadingStatus = {
    LOADING: "LOADING",
    LOADED: "LOADED",
    FAILED: "FAILED",
    AUTH_FAILURE: "AUTH_FAILURE",
  };

  const stableMap = {
    panTo: mapsMocks.panTo,
    setZoom: mapsMocks.setZoom,
    fitBounds: mapsMocks.fitBounds,
  };
  const stablePlacesLib = {
    AutocompleteSessionToken: mapsMocks.MockAutocompleteSessionToken,
    AutocompleteSuggestion: {
      fetchAutocompleteSuggestions: mapsMocks.fetchAutocompleteSuggestions,
    },
  };
  const stableGeocodingLib = {
    Geocoder: mapsMocks.MockGeocoder,
  };

  return {
    APILoadingStatus,
    APIProvider: ({ children }: any) => <div data-testid="mock-api-provider">{children}</div>,
    Map: ({ children, onClick }: any) => (
      <div
        data-testid="mock-google-map"
        onClick={() =>
          onClick?.({
            detail: { latLng: { lat: 5.5411, lng: -0.2289 } },
          })
        }
      >
        {children}
      </div>
    ),
    AdvancedMarker: ({ children }: any) => <div data-testid="mock-marker">{children}</div>,
    Pin: () => <div data-testid="mock-pin" />,
    useApiLoadingStatus: () => APILoadingStatus.LOADED,
    useMap: () => stableMap,
    useMapsLibrary: (lib: string) => {
      if (lib === "places") return stablePlacesLib;
      if (lib === "geocoding") return stableGeocodingLib;
      return null;
    },
  };
});

import LocationPinpointPicker, {
  type SelectedLocationValue,
} from "@/components/LocationPinpointPicker";

function ControlledPicker({
  initialValue = {
    residentialAddress: "",
    latitude: null,
    longitude: null,
    placeId: null,
  },
  onLatestChange,
}: {
  initialValue?: SelectedLocationValue;
  onLatestChange?: (val: SelectedLocationValue) => void;
}) {
  const [val, setVal] = React.useState<SelectedLocationValue>(initialValue);
  return (
    <LocationPinpointPicker
      value={val}
      onChange={(next) => {
        setVal(next);
        onLatestChange?.(next);
      }}
    />
  );
}

describe("LocationPinpointPicker autocomplete dropdown and map fallback", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("VITE_GOOGLE_MAPS_API_KEY", "test-maps-key");
    mapsMocks.fetchAutocompleteSuggestions.mockReset();
    mapsMocks.fetchFields.mockReset();
    mapsMocks.geocode.mockReset();
    mapsMocks.panTo.mockReset();
    mapsMocks.setZoom.mockReset();
    mapsMocks.fitBounds.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("keeps the map closed initially, shows location suggestions while typing, and fills coordinates on selection", async () => {
    let latest: SelectedLocationValue | null = null;

    mapsMocks.fetchAutocompleteSuggestions.mockResolvedValue({
      suggestions: [
        {
          placePrediction: {
            placeId: "place-korlebu",
            mainText: { text: "Korle Bu Teaching Hospital" },
            secondaryText: { text: "Guggisberg Ave, Accra, Ghana" },
            text: { text: "Korle Bu Teaching Hospital, Guggisberg Ave, Accra, Ghana" },
            toPlace: () => ({
              id: "place-korlebu",
              displayName: "Korle Bu Teaching Hospital",
              formattedAddress: "Korle Bu Teaching Hospital, Guggisberg Ave, Accra, Ghana",
              location: { lat: () => 5.5376, lng: () => -0.2274 },
              viewport: null,
              fetchFields: mapsMocks.fetchFields.mockResolvedValue(undefined),
            }),
          },
        },
      ],
    });

    render(<ControlledPicker onLatestChange={(v) => { latest = v; }} />);

    // Map is hidden initially until needed
    expect(screen.queryByTestId("mock-google-map")).toBeNull();

    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "Korle Bu" } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(mapsMocks.fetchAutocompleteSuggestions).toHaveBeenCalledWith(
      expect.objectContaining({
        input: "Korle Bu",
        region: "gh",
        language: "en",
        internalUsageAttributionIds: ["gmp_mcp_codeassist_v1_aistudio"],
      }),
    );

    const option = screen.getByRole("option", { name: /Korle Bu Teaching Hospital/i });
    expect(option).toBeTruthy();

    await act(async () => {
      fireEvent.mouseDown(option);
      await Promise.resolve();
    });

    expect(latest).toEqual({
      residentialAddress: "Korle Bu Teaching Hospital, Guggisberg Ave, Accra, Ghana",
      latitude: 5.5376,
      longitude: -0.2274,
      placeId: "place-korlebu",
    });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("opens the Google Map fallback when clicking 'Can't find your location?' and pins location from map click", async () => {
    let latest: SelectedLocationValue | null = null;

    mapsMocks.fetchAutocompleteSuggestions.mockResolvedValue({
      suggestions: [
        {
          placePrediction: {
            placeId: "place-accra",
            mainText: { text: "Accra Mall" },
            secondaryText: { text: "Spintex Rd, Accra" },
            text: { text: "Accra Mall, Spintex Rd, Accra" },
            toPlace: () => ({
              fetchFields: mapsMocks.fetchFields,
            }),
          },
        },
      ],
    });

    mapsMocks.geocode.mockResolvedValue({
      results: [
        {
          formatted_address: "14 Worship Lane, Mamprobi, Accra, Ghana",
          place_id: "place-mamprobi",
        },
      ],
    });

    render(<ControlledPicker onLatestChange={(v) => { latest = v; }} />);

    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "Mamprobi" } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    const fallbackBtn = screen.getByRole("button", {
      name: /Can't find your location\? Open Map to Pick/i,
    });
    fireEvent.mouseDown(fallbackBtn);

    const mapEl = screen.getByTestId("mock-google-map");
    expect(mapEl).toBeTruthy();

    await act(async () => {
      fireEvent.click(mapEl);
      await Promise.resolve();
    });

    expect(mapsMocks.geocode).toHaveBeenCalledWith({
      location: { lat: 5.5411, lng: -0.2289 },
    });
    expect(latest).toEqual({
      residentialAddress: "14 Worship Lane, Mamprobi, Accra, Ghana",
      latitude: 5.5411,
      longitude: -0.2289,
      placeId: "place-mamprobi",
    });
  });

  it("automatically opens the Google Map fallback when search returns zero suggestions", async () => {
    mapsMocks.fetchAutocompleteSuggestions.mockResolvedValue({
      suggestions: [],
    });

    render(<ControlledPicker />);

    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "Hidden Lane Accra" } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(screen.getByTestId("mock-google-map")).toBeTruthy();
    expect(screen.getByText(/No exact location match found in suggestions/i)).toBeTruthy();
  });
});
