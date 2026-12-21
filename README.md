<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
  <img src="docs/images/logo-light.svg" width="96" height="96" alt="SIGAP Bencana logo: an S drawn from three contour lines around an amber summit point">
</picture>

# SIGAP Bencana

**Open-data web GIS for disaster early warning and mitigation across Indonesia**

**Live: [sigap-bencana.malaysiawest.cloudapp.azure.com](https://sigap-bencana.malaysiawest.cloudapp.azure.com)**

Earthquakes, volcanoes, floods, landslides, and heavy rain on one map, checked against official data from BMKG, PVMBG, and BNPB.

[![Node.js 22.12+](https://img.shields.io/badge/Node.js-22.12%2B-3c873a?logo=nodedotjs&logoColor=white)](server/package.json)
[![PostGIS 3.6](https://img.shields.io/badge/PostGIS-3.6-336791?logo=postgresql&logoColor=white)](docker-compose.yml)
[![Leaflet 1.9](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet&logoColor=white)](web/package.json)
[![MapLibre GL JS 6](https://img.shields.io/badge/MapLibre_GL_JS-6-396cb2?logo=maplibre&logoColor=white)](web/package.json)
[![Python 3.11](https://img.shields.io/badge/Python-3.11-3776ab?logo=python&logoColor=white)](research/requirements.txt)
[![Data recorder](https://github.com/Bintangilham10/webgis-bencana-alam/actions/workflows/rekam-data.yml/badge.svg)](https://github.com/Bintangilham10/webgis-bencana-alam/actions/workflows/rekam-data.yml)

[Features](#what-it-does) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Landslide research](#landslide-research-sigap-l) · [Quick start](#quick-start) · [API](#api) · [Data sources](#data-sources-and-attribution) · [Bahasa Indonesia](README.id.md)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/app-dark.jpg">
  <img src="docs/images/app-light.jpg" alt="SIGAP Bencana map of Indonesia with the SIGAP 3-day outlook for every regency, active faults, earthquakes of the last 7 days, and volcano alert levels, with the overview panel on the left">
</picture>

> [!IMPORTANT]
> SIGAP is a student research system, **not an official warning service**. For safety decisions, follow [BMKG](https://www.bmkg.go.id/), [MAGMA Indonesia (PVMBG)](https://magma.esdm.go.id/), and your local BPBD or [BNPB](https://bnpb.go.id/).

SIGAP (*Sistem Informasi Geospasial Antisipasi & Peringatan*) is the term project for the Web-Based Mapping Technology course (ACK4LBB3) at Telkom University. It is also the instrument for a research track on landslide early warning. The interface is in Indonesian, because it is built for people living in Indonesia.

The logo is an **S drawn from three contour lines** around an amber summit point. The S stands for SIGAP, the contour lines stand for terrain, and the point is the place being watched. When the app loads, the point appears first, the contours are plotted one by one, and a signal pulses out through them.

## At a glance

| 514 | 69 | 401 | 1,884 | 10 |
|:---:|:---:|:---:|:---:|:---:|
| regencies and cities, each with a 3-day SIGAP outlook every 12 hours | volcanoes with live PVMBG alert levels | active fault segments (PuSGeN 2024) | landslide events in the deduplicated inventory | open data feeds in the research archive |

## What it does

<table>
<tr>
<td width="50%" valign="top">

### Live hazards on one map
- **SIGAP 3-day outlook** for all 514 regencies and cities, recomputed every 12 hours: heavy rain, flood, and landslide levels from Open-Meteo rain at 3,219 monitoring points × InaRISK hazard classes. The map always covers today and the next two days. It is on by default, and each popup shows BMKG's official warning next to it. It is a system indication, not an official warning.
- **Earthquakes** from BMKG, synced every 60 seconds. BMKG's public feeds list M 5+ and felt earthquakes only, so smaller unfelt events are not shown or counted. Circles are sized by magnitude, coloured by depth class, and fade over 7 days. Popups carry the tsunami flag, the ShakeMap, the USGS magnitude when USGS recorded the same event, and the GFZ moment magnitude and focal mechanism (fault type) when GFZ computed one.
- **USGS earthquakes for comparison** (off by default): the U.S. Geological Survey catalogue for the same region, synced every minute. USGS lists unfelt events from about M 4 that BMKG's public feeds leave out, while small felt earthquakes appear only in BMKG. Hollow rings are sized by magnitude; an event in both catalogues (origin times within 60 s, epicentres within 100 km) shows as a BMKG disc inside a ring, and each popup names its counterpart. USGS events are not counted in the overview or in risk checks.
  - For larger earthquakes (about 120 a year in the Indonesian region) the popup adds the **PAGER impact estimate**: a green, yellow, orange, or red level for fatalities and economic losses, with the USGS PDF summary. BMKG popups with a USGS counterpart show the level too.
  - For about 55 earthquakes a year the popup adds the **USGS Ground Failure estimate** of earthquake-triggered landslides and liquefaction: alert level, affected area (km²), and exposed population. "Landslide map" and "liquefaction map" buttons draw the estimated share of area affected on the map, in the official USGS legend colours.
  - Both products arrive about 20–60 minutes after an earthquake. The server fetches the detail only when USGS revises the event, at most every 10 minutes per event.
  - USGS often publishes or revises an earthquake in this region more than a day later: 72 of its 106 events from 13 Oct–9 Nov 2026 were last updated more than 24 hours after the earthquake. The daily feed no longer lists such events, so once an hour the server re-reads the past week of USGS, EMSC, and GFZ.
- **EMSC earthquakes for comparison** (off by default): the European-Mediterranean Seismological Centre catalogue for the same region, synced every 2 minutes. In Indonesia most of its events come from BMKG's full catalogue (1,160 of 1,344 events, 19 Sep–19 Oct 2026), including small events from about M 1 that BMKG's public feeds leave out; the rest come from EMSC, USGS, MetMalaysia, GFZ, and others. Small dots are coloured by depth class, and each popup names the agency that located the event. Not counted in the overview or risk checks.
- **GFZ earthquakes with focal mechanisms** (off by default): the GEOFON catalogue of GFZ Potsdam (Germany) for the same region, synced every 3 minutes. GFZ runs the GEOFON seismograph network with BMKG, with 21 stations in Indonesia, and computes its own moment magnitude and focal mechanism, which BMKG's public feeds do not carry. Events with a mechanism (about Mw 5 and above, a few hours after the earthquake) are drawn as beach balls and labelled thrust, normal, strike-slip, or oblique after Frohlich (1992); the others (from about M 4.3) are diamonds. Each popup gives the two nodal planes and how many minutes after the earthquake GFZ first published it. A separate layer shows the **22 international seismograph stations in Indonesia** (21 GEOFON, 1 Global Seismographic Network).
- **GDACS alerts** (off by default): Global Disaster Alert and Coordination System (European Commission JRC and UN OCHA) alerts for Indonesia covering floods, earthquakes, volcanoes, tropical cyclones, droughts, and wildfires. Orange and red alerts from the last 12 months and green alerts from the last 7 days are shown (green earthquakes are left to the earthquake layers), with the official GDACS map icons in the colour of the alert level. Multi-country events whose GDACS point lies outside the Indonesian region are left out. GDACS levels estimate humanitarian impact; they are not national warning levels.
- **Volcanoes** from MAGMA Indonesia, synced every 30 minutes, with alert level I–IV, eruption status, and aviation ash warnings (VONA).
- **Heavy-rain warnings** from BMKG CEWS for the current dasarian (10-day period), drawn on regency boundaries and listed in the overview. If BMKG turns the server away, the same product is read from the recorder archive on GitHub, which fetches it every few hours, and the API response says so (`source: "arsip"`). Since 7 December 2026 the CEWS site has refused both the server and the recorder with HTTP 403 (on 13 December its answer to any program was an anti-bot check page), so a dasarian that the archive does not hold is reported as unavailable: the API answers 502 with `reason: "sumber_menolak"` and the app writes "tidak tersedia" where the warning would be, without an error state. SIGAP does not work around that check.
- **BMKG nowcast weather warnings** (CAP 1.2), synced every 5 minutes: hatched sub-district polygons where BMKG expects heavy rain and thunderstorms within about 2 hours, mapped to regencies and listed in the overview. BMKG republishes the same warning file under new identifiers, so SIGAP keys each warning on its file URL; that leaves about 80 warnings a day.
- **Rain from satellite**: the latest 30-minute NASA GPM IMERG rainfall, about 4–6 hours behind real time (the legend shows the data time).
- **Clouds from Himawari-9** (JMA, Japan; off by default): infrared cloud-top temperature every 10 minutes, about 30–75 minutes behind, through NASA GIBS. The browser makes cloud-free ground transparent so the basemap stays visible, while cold convective tops keep their colours. GIBS lists a new image before all its tiles exist, so the server picks the newest time whose test tiles over Indonesia are published, and any tile still missing falls back to the image 10–30 minutes earlier.
- **Rain measured at weather stations** (off by default): 24-hour rainfall from the rain gauges of about 55 BMKG synoptic stations, coloured by BMKG's daily rain categories, plus the weather and temperature of the latest report and a 7-day chart of daily totals. BMKG does not publish raw station data, but the stations report every 6 hours to the WMO exchange network; SIGAP reads those SYNOP reports from the NOAA/NWS telecommunication gateway about 20 minutes later and decodes them itself. Stations at airports also show the current METAR weather from the NOAA Aviation Weather Center. This is the only rainfall in SIGAP that is measured on the ground rather than modelled or seen from space.
- **Sea level from tide gauges** (off by default): one-minute sea level from about 12 Indonesian harbour tide gauges, through the IOC–UNESCO Sea Level Station Monitoring Facility. A popup charts the last 12 hours and, below it, what is left after SIGAP removes the tide (a least-squares fit of the M2, K1, and M4 constituents over 15 hours): harbour oscillations, weather effects, or a tsunami if there is one. On three days of normal data from six gauges that residual stayed under 10 cm 99% of the time. It is an observation, not a tsunami warning; those come only from BMKG.
- **Landslides**: 1,884 past events from PVMBG and MAGMA, coloured by age.
- **Hazard maps** from BNPB InaRISK for earthquake, extreme weather, flood, landslide, and volcano, in the three official BNPB classes, plus the PVMBG landslide susceptibility zones (ZKGT) in the same colours.
- **Geology and boundaries**: active faults, tectonic plate boundaries (Bird 2003), and 514 regency and city boundaries.

</td>
<td width="50%" valign="top">

### Risk check for any point
Pick a point by search, GPS, right-click, or long press. SIGAP runs 12 lookups in parallel (web services and PostGIS queries) and returns one profile:
- any BMKG nowcast weather warning in force at the point, as a banner above the profile and the first tip;
- a 3-day outlook (Normal, Waspada, Siaga, Awas) for heavy rain, flood, and landslide, from rainfall × hazard class, with the same rules as the regency outlook. Points outside every regency are labelled coast (within 1 km, using the nearest regency), sea, or outside Indonesia, where no outlook is computed;
- the five InaRISK hazard indices;
- the nearest active fault and volcanoes, drawn as distance lines;
- recent earthquakes within 100 km;
- a 7-day GloFAS (Copernicus) river discharge forecast to compare with the flood outlook: ensemble median and range at the nearest ~5 km cell, rated against 2-, 5-, and 20-year flood discharges that SIGAP derives from the cell's 1997–2024 annual maxima (stored per cell, so the long history is fetched once). It loads separately (`/api/river`), so it does not slow the risk check;
- **landslide and rain**: the PVMBG monthly landslide forecast and susceptibility zone, the BMKG heavy-rain warning for the regency, rain over the last 3 days, the odds of ≥ 50 mm from 51 ECMWF ensemble members, terrain slope, and past landslides within 5 km;
- **evacuation and a safe route**: the nearest evacuation sites and assembly points mapped in OpenStreetMap, plus hospitals, clinics, police, and fire stations. OSM does not say whether a site is safe, so sites inside a high InaRISK flood or landslide class are flagged. Each one can be routed to on foot, by motorbike, or by car (Valhalla, with OSRM as a fallback). Every candidate route is scored by the metres it runs through high flood and landslide classes; when all of them cross one, SIGAP asks Valhalla again with those zone blocks excluded. The suggested route is the least exposed one that takes at most 1.75 times the fastest time plus 2 minutes, and red segments mark what cannot be avoided, such as a destination inside a zone.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Built for the field
- An opening page that tours the product before the map: real screenshots in tablet, laptop, and phone mockups, live counts, the features, how the outlook is computed, and the data sources. Opening the map reveals it through an expanding circle.
- **Live notifications** over Server-Sent Events for new BMKG earthquakes, volcano level changes, and BMKG weather warnings: a bell with a badge, toasts, and an optional sound and browser notification. They can be limited to the area around you (earthquakes within 150 km, volcanoes within 100 km, weather warnings in your regency or within 30 km). A browser that reconnects receives what it missed in the last 24 hours, and a simulation button demonstrates the flow without touching the server.
- **Notifications while SIGAP is closed (Web Push).** An option in the notification panel keeps earthquakes, volcano level changes, and weather warnings for your area arriving after the tab or the browser is closed. The server encrypts each message for the receiving browser and sends it through that browser's own push service (Google, Mozilla, Microsoft) with no third-party library: the RFC 8291 encryption and the RFC 8292 server identification are written with `node:crypto` and tested against the worked example in the RFC. Who gets a message follows the same rule as the on-page alerts. Your position is never sent to the server, except when you turn this option on while an area is set: the server then stores that area rounded to 0.1° (about 11 km) to choose your notifications, and deletes it when you turn the option off. Without an area only earthquakes and volcanoes are sent. A "send a test notification to this device" button checks the path. Every message is logged together with the time the service worker reports receiving it, so push latency is measured on one clock (the server's). Not available on iPhone yet, which requires the app to be installed to the Home Screen.
- **Position tracking** with `watchPosition`: the map follows you, and on a safe route a status chip shows the distance left and warns when you are more than 60 m off the route or on a red segment. The position stays in the browser unless you ask for a risk check or a route.
- Full-bleed map with floating panels; on phones the panel becomes a bottom sheet.
- Dark and light themes, flat colours, and one blue accent. Bright colours are reserved for hazard data.
- Cartographic essentials: collapsible legend, scale bar with a 1:n reading, north arrow, and cursor coordinates in WGS84, UTM, and EPSG:3857.
- Animations switch off when the system asks for reduced motion.
- **3D terrain view.** A **3D** button in the map toolbar redraws the map on a terrain model with MapLibre GL JS. Every base map, the InaRISK hazard maps and ZKGT, faults, boundaries, markers, the risk check, and the safe route appear on the relief, so a landslide zone can be read against its slope and a volcano hazard zone against its valleys. The Leaflet map stays in charge of layers, popups, and the risk check, and the 3D scene mirrors it, so features work in both views without being written twice. Elevation comes from Terrain Tiles on AWS (SRTM, about 30 m in Indonesia). Relief exaggeration follows the viewing distance: 1.5× up close, rising in steps to 20× for the whole country, where a smaller factor would not be visible. Fixed values (1×, 1.5×, 2×) can be chosen, and the factor in use is always shown. On the plain canvas base maps the terrain is tinted by height and sea depth in one neutral hue, which the map legend explains while the view is open; thematic area fills are drawn under the hillshade and fade as the view gets closer, and base-map labels are hidden from far away. The satellite rain and cloud layers are drawn on a 2D canvas and stay 2D only. The MapLibre code (about 306 kB gzipped) is downloaded only when the view is first opened.
- **Ask SIGAP (assistant).** A chat panel, opened from a button at the top of the map toolbar or from a field in the Overview tab, answers questions in Indonesian about recent earthquakes, volcano levels, weather warnings, the 3-day outlook, the risk at a place, measured rain, and nearby evacuation sites. The language model (Google Gemini, or another service that speaks the OpenAI chat format, such as SEA-LION) reads current facts only through eleven read-only tools that call the same functions as the map, and under each answer the app itself lists the data rows those tools returned, with their source and data time. The model can also move the map to the earthquake, volcano, regency, or point in question. Limits live in server code, not only in the instructions to the model: tool rounds per question, a daily question cap, a per-network rate limit. The server stores no question or answer text. The assistant is off unless the server has a model provider key (`GEMINI_API_KEY`, or `ASISTEN_API_URL` with its key and model for another provider); how well it answers has not been measured yet.
- **Data for other apps.** A developer API (`/api/v1`) with free API keys and a documentation page lets other teams read the earthquakes, volcano levels, weather warnings, outlook, and notification stream the map itself uses.

</td>
<td width="50%" valign="top">

### A research archive that fills itself
Several official products vanish once they expire, such as short weather warnings, revised earthquake parameters, and monthly forecasts. A small recorder on GitHub Actions saves them to the [`arsip-data`](https://github.com/Bintangilham10/webgis-bencana-alam/tree/arsip-data) branch every 15 minutes. That archive becomes the ground truth for testing warnings during the 2026/27 rainy season.

</td>
</tr>
</table>

## Screenshots

**Opening page.** A product tour built from real screenshots of the app (`web/public/images/landing/`, dark and light versions that follow the theme). The hero shows the app on a tablet mockup that tilts upright as you scroll, and the live counts come from the same API as the overview. In the feature tour a laptop mockup stays pinned and slides to the next screenshot as you read: the overview, the 3-day outlook, BMKG rain warnings, and the risk check. Motion stops when the system asks for reduced motion.

![Opening page: the headline "Semua informasi bencana Indonesia, di satu peta." with live counts, above a tablet mockup showing the SIGAP map and overview panel](docs/images/landing.jpg)

**Risk check in Lembang, West Java.** The point sits 1.4 km from the Lembang Fault and 4.9 km from Tangkuban Parahu, and InaRISK rates its earthquake hazard as high (0.862).

![Risk check profile for Lembang with distance lines to the Lembang Fault and Tangkuban Parahu volcano](docs/images/risk-check-lembang.jpg)

**Landslide check in Banjarnegara, Central Java.** PVMBG susceptibility zones (ZKGT) share the InaRISK colours, and past landslides appear as purple triangles, darker for more recent events. The risk card adds the monthly PVMBG forecast, the BMKG heavy-rain warning, rain over the last 3 days, the ensemble odds of heavy rain, and the terrain slope.

![Banjarnegara with PVMBG landslide susceptibility zones, past landslides as purple triangles, and the landslide section of the risk card](docs/images/landslide-banjarnegara.jpg)

**BMKG heavy-rain warnings for 21–30 September 2026.** Ten regencies in North and West Sumatra were under Waspada. Picking one in the overview flies the map there and opens the warning with a link to BMKG.

![Agam regency highlighted as Waspada on the heavy-rain warning layer, with the warning list in the overview panel](docs/images/rain-warnings-agam.jpg)

**SIGAP 3-day outlook for 29 September–1 October 2026.** All 514 regencies are rated: Nias Selatan is Awas, Kepulauan Mentawai is Siaga, four regencies are Waspada, and 508 are Normal. The Nias Selatan level comes from one monitoring point in a high flood-hazard zone, where the model forecasts 261.6 mm for 30 September. The popup lists the three hazards with their reasons and can open the risk check at that point. It also shows BMKG's official CEWS level (Aman for this dasarian), because one uncalibrated 9 km forecast cell can be enough to raise a regency.

![Nias Selatan at Awas on the SIGAP 3-day outlook, with Kepulauan Mentawai at Siaga, the regency popup, and the outlook summary in the overview panel](docs/images/outlook-nias-selatan.jpg)

<table>
<tr>
<td width="50%"><img src="docs/images/mobile-overview.jpg" alt="Phone layout: map with the overview bottom sheet"></td>
<td width="50%"><img src="docs/images/mobile-risk.jpg" alt="Phone layout: risk profile for Lembang in the bottom sheet"></td>
</tr>
<tr>
<td align="center">Phone layout: overview</td>
<td align="center">Phone layout: risk profile</td>
</tr>
</table>

## How the 3-day outlook works

Every 12 hours the server rates heavy rain, flood, and landslide for all 514 regencies and cities, day by day. Every run is stored, Normal regencies included, with one level per regency, hazard, and day (`indikasi_hari`), so the outlook can be verified against events later at each lead time.

1. **Hazard zones.** InaRISK flood and landslide classes for the whole country, at about 550 m, are loaded into PostGIS rasters and clipped to each regency. The same step records the area of each class per regency. The 0–1 index is split into thirds with the upper bound included (low ≤ 1/3, medium ≤ 2/3, high > 2/3), because the InaRISK landslide index stores PVMBG susceptibility zones as exactly 1/3, 2/3, and 1.
2. **Monitoring points.** Each regency gets up to three points per hazard, in the 0.25° cells with the highest class, plus one reference point. The server smooths the 550 m export, so each point's class is checked against the native 100 m InaRISK value (`getSamples`), and every point is checked to lie inside its own regency. The risk check at that point therefore shows the same class.
3. **Rain.** Open-Meteo daily rain for the past 3 and next 4 days at every monitoring point, at the same coordinates the risk check uses. In Indonesia Open-Meteo serves ECMWF IFS at 9 km, much finer than a 0.25° cell, so the rain is not averaged over a cell. The job asks for 100 points per request with pauses, about 3,200 calls per run, which is why it runs every 12 hours within the free quota.
4. **Rules v1.1** in [`rules.json`](recorder/src/lib/rules.json), applied to each forecast day:
   - heavy rain follows the BMKG category: heavy, very heavy, and extreme rain give Waspada, Siaga, and Awas;
   - flood and landslide use the SIGAP-L trigger: a score from the rain of that day and of the two days before, including rain that already fell. The score gives a trigger level from 1 to 3, and the level and the hazard class at the point (the flood class for flood, the landslide class for landslide) together give Waspada, Siaga, or Awas.

   A regency takes the highest level among its points on each day. The map and the API show the worst day from today to two days ahead, so a peak that has passed no longer colours the map.

The landslide rule is the model that was frozen and then tested on the 2022–2025 landslides (see [Landslide research](#landslide-research-sigap-l)). The trigger levels are set so that level 1 or higher occurs on about 10% of ordinary days at places where landslides have happened. Because the score adds logarithms, extreme rain after two completely dry days can stay below the trigger; such a day still shows as a heavy-rain indication. The rule flags far more regencies than the one before it: recomputed on the 113 archived forecast cycles of 1 October to 26 November 2026, a landslide indication of Waspada or higher appears in the 3-day window for 23% of the regencies on average (4% with v0.2), Siaga or higher for 8%, and Awas for 1%; on the wettest days it reaches 56%. That is the price of catching 22% instead of 3% of the landslide days.

Since v1.1 (7 December 2026) the flood rule uses the same trigger with the flood hazard class, in place of the daily rain category. The trigger was frozen on landslides. For floods it was not calibrated, only checked on the floods of October and November 2026 with the forecasts recorded at the time, where it separated flood days better than the rule before it (see [the flood check](#flood-check-rq-f)). It also flags far more regencies: on the 121 archived cycles of October and November 2026 a flood indication of Waspada or higher appears in the 3-day window for 20% of the regencies on average (1% with the earlier rule), Siaga or higher for 5%, and Awas for 0.5%; on the wettest days it reaches 52%. Two things change for single days. One extreme day after two dry days no longer raises a flood indication: 150 mm after 0 mm stays Normal, where the earlier rule gave Awas in a high flood zone (the heavy-rain indication still shows Awas). And 160 mm after 12 mm in a high flood zone gives Siaga, where the earlier rule gave Awas.

The heavy-rain rule is a first rule that has not been calibrated. Checked against the rain gauges of 56 BMKG stations for 10–30 November 2026, it fired before 1 of the 46 days on which a station measured heavy rain (see [heavy rain against station gauges](#heavy-rain-rq-h)). Everything is labelled as a system indication, not an official warning, and BMKG's CEWS level is shown next to it.

## Architecture

```mermaid
flowchart LR
  subgraph sources["Open data sources"]
    BMKG["BMKG<br/>earthquakes, CAP warnings, CEWS"]
    ESDM["PVMBG / MAGMA<br/>volcanoes, landslide forecast"]
    BNPB["BNPB InaRISK<br/>hazard index, ZKGT"]
    OM["Open-Meteo<br/>rain, ECMWF ensemble, DEM"]
    OSMN["OpenStreetMap<br/>Nominatim, Overpass"]
    ROUTING["FOSSGIS<br/>Valhalla, OSRM"]
    NASA["NASA GIBS<br/>IMERG rain"]
  end

  subgraph server["server/ (Node.js, Express)"]
    SYNC["Scheduler<br/>quakes 60 s, CAP 5 min, volcanoes 30 min,<br/>3-day outlook 12 h, OSM facilities weekly"]
    API["REST API<br/>GeoJSON, SSE notifications"]
    RISK["Risk check<br/>12 lookups in parallel"]
  end

  DB[("PostgreSQL 18<br/>PostGIS 3.6")]
  WEB["web/<br/>Vite + Leaflet"]
  REC["recorder/<br/>GitHub Actions, every 15 min"]
  ARCH[("arsip-data<br/>branch")]
  RES["research/<br/>Python analysis"]

  BMKG --> SYNC
  ESDM --> SYNC
  OM --> SYNC
  BNPB -. hazard classes, at seed .-> DB
  SYNC --> DB
  DB --> API
  BNPB --> RISK
  OM --> RISK
  ESDM --> RISK
  BMKG --> RISK
  RISK --> API
  OSMN --> API
  OSMN -->|evacuation sites| SYNC
  ROUTING -->|safe route| API
  NASA -->|latest time| API
  NASA -->|map tiles| WEB
  API --> WEB
  sources --> REC
  REC --> ARCH
  ARCH --> RES
  RES -->|landslide history| DB
```

- **Server.** Express 5 with plain SQL on PostGIS, so every spatial query can be read and cited. Distances are computed on the ellipsoid (`geography`); nearest neighbours use GiST indexes. External calls are cached, and a slow or failing source never breaks the rest of a response.
- **Web.** Vanilla JavaScript on Vite and Leaflet, with no CSS framework. The font is self-hosted (±27 KB). MapLibre GL JS draws the optional 3D terrain view and is loaded on demand.
- **Recorder.** A separate Node package with no dependency on the server. It writes append-only files, so a revised product shows up as a new file instead of overwriting the old one.
- **Shared definitions.** The server reuses the recorder's parsers for BMKG CEWS, PVMBG, and the ensemble summary, and the outlook rules and rain reader live in the recorder too. The app and the research archive therefore count things the same way, and the recorder can compute the SIGAP outlook on its own.

## Landslide research (SIGAP-L)

Indonesia has official landslide products: the monthly landslide potential forecast from PVMBG and the dasarian (10-day) heavy-rain warnings from BMKG. We have not found a study that measures how well they match landslides that actually happened. SIGAP-L sets out to do that, and then to test whether an open-data model can do better.

| Question | What is measured | Status |
|---|---|---|
| **RQ-L1** | Skill of the PVMBG monthly forecast and BMKG CEWS warnings, 2022–2025, using a matched case-control design and EDuMaP | First results (below) |
| **RQ-L2** | Does soil moisture before the triggering rain add anything to rainfall alone for telling landslide days from other days? | **Not supported.** On the 2022–2025 landslides the model with soil moisture was no better than rainfall alone (AUC difference 0.000 [−0.002, 0.001]) |
| **RQ-L3** | Does a daily SIGAP-L model, built on 2017–2021 landslides and then frozen, tell *when* landslides happened in 2022–2025 better than the two official products, and does that hold with rain forecasts issued 1 and 2 days ahead? | **Supported** (7 Dec 2026): AUC 0.72 against 0.56 and 0.58 for the two official products, and 0.77–0.80 with ECMWF forecasts issued 1 and 2 days earlier. On *where*, the rain trigger alone is weak: 0.60 against other points in the same province, below the PVMBG susceptibility maps (0.64 and 0.66) |
| **RQ-L4** | Does the SIGAP-L trigger, driven by rain forecasts recorded in real time, tell landslide days from other days in the same regency in the 2026 rainy season, and does app rule v1.0 do it better than v0.2? | **Supported** for October–November 2026 (7 Dec 2026): paired AUC 0.72 [0.62, 0.80] on 101 landslides reported in the news; the v1.0 levels beat the v0.2 levels by 0.10 [0.04, 0.16]. The event list has not been checked by hand yet, and the months from December on are still to come |
| **RQ-F** | Does the same trigger, without any refitting, tell flood days from other days in the same regency when driven by the forecasts recorded in real time, and does a flood rule built on it do better than the flood rule the app ran until then? | **Supported** for October–November 2026 (7 Dec 2026): paired AUC 0.674 [0.565, 0.765] on 111 floods reported in the news; the levels of the rule built on the trigger beat the levels of the earlier rule by 0.074 [0.015, 0.130]. As the protocol said beforehand, that rule is now the app's flood rule (v1.1). The trigger is not better than the forecast rain of the day alone, the event list has not been checked by hand yet, and the months from December on are still to come |
| **RQ-H** | Does the forecast rain behind the heavy-rain indication tell the days on which a BMKG station measured heavy rain (50 mm or more in 24 hours) from other days at the same station, and how often does the indication fire compared with measured heavy rain? | **Not supported** for 10–30 November 2026 (7 Dec 2026): within-station AUC 0.571 [0.484, 0.653] on 46 heavy-rain days at 56 stations, an interval that includes 0.5. The running indication fired one third as often as heavy rain was measured and came before 1 of the 46 events. A candidate threshold (37.5 mm) is frozen and will be tested on December; the app is not changed |

The analysis plan was written and committed **before any result was computed** ([`research/PROTOKOL.md`](research/PROTOKOL.md), commits `88819cd` and `9da4339`). Version 1.1 added one rule after a data check: 83 of 788 PVMBG field reports fall on 1 January, a placeholder for "year only", so those dates are kept out of the main monthly analysis.

RQ-L2 and RQ-L3 follow the same rule in [`research/PROTOKOL_LONGSOR.md`](research/PROTOKOL_LONGSOR.md). The model is a conditional logistic regression on rain in the last 33 days and soil moisture three days earlier, with four fixed candidates chosen by leave-one-year-out cross-validation. It is tested once on the RQ-L1 cases and controls, next to the PVMBG forecast, the BMKG warnings, the rainfall thresholds of Indonesia's national landslide warning system (BILEWS), and the rule the app runs today. Rain and soil moisture come from the ECMWF IFS archive that the app's forecasts also come from, with NASA's IMERG satellite rain as a second source. The development and test scripts refuse to run until the protocol is committed and on `origin/main`.

**Result of the confirmatory test** (7 Dec 2026; 294 landslides of 2022–2025 with an exact date, which form 185 clusters of the same day and regency; intervals from a cluster bootstrap). The full tables are in [`research/results/rq_l23_ringkasan.md`](research/results/rq_l23_ringkasan.md) (in Indonesian).

| What was compared | SIGAP-L | Other | Difference |
|---|---|---|---|
| Landslide day vs the same day in other months, against the PVMBG monthly forecast | 0.724 | 0.562 | 0.162 [0.097, 0.224] |
| Same, against the BMKG heavy-rain warnings | 0.725 | 0.575 | 0.150 [0.005, 0.278] |
| Landslide day vs other days in the same month | 0.716 [0.660, 0.763] | 0.5 by design for a monthly product; 0.525 for BMKG | |
| Model with soil moisture vs rainfall only | 0.722 | 0.722 | 0.000 [−0.002, 0.001] |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="research/results/rq_l23_auc_en_gelap.png">
  <img src="research/results/rq_l23_auc_en.png" alt="Dot-and-interval chart of paired AUC for eight scores in two panels. Against other days in the same month: SIGAP-L 0.716, BMKG warning 0.525, PVMBG monthly potential 0.5 by design. Against the same day in other months: SIGAP-L 0.724, BMKG warning 0.575, PVMBG monthly potential 0.562. One-day rain and the BILEWS effective 3-day rain sit close to SIGAP-L; the BILEWS operational thresholds and both app rules sit between 0.51 and 0.57.">
</picture>

- The chosen model is the simplest candidate: rain on the day and on the two days before. Rain from days 3–32 and soil moisture added nothing, in cross-validation or in the test.
- It keeps its skill as a forecast. For the 110 landslides since February 2024, the within-month AUC is 0.79 with archived rain, 0.77 with the ECMWF forecast issued one day earlier and 0.80 two days earlier (GFS 0.71 and 0.76, JMA 0.73 and 0.73).
- It is not better than the rain of the day alone (difference −0.011 [−0.048, 0.028]). The gain over the official products comes from updating every day with open rain data, not from a complex model.
- With IMERG satellite rain the same model form reaches 0.745 within the month and 0.792 against other months.
- The difference against the BMKG warnings passes narrowly under the cluster bootstrap. With equal weight per cluster the interval is [0.147, 0.266].
- The trigger says when, not where. Against other points in the same province on the same day its AUC is 0.596 [0.551, 0.644], and against other points in the same regency 0.544 [0.489, 0.602], an interval that includes 0.5. The PVMBG monthly potential (0.636) and the susceptibility zones it is built on (0.660) do better on that question; the difference between SIGAP-L and the zones is −0.064 [−0.118, −0.003]. With IMERG rain the trigger reaches 0.683 within a province. That is why rule v1.0 multiplies the trigger level by the hazard class (0.563 against 0.507 for v0.2). This spatial stage was computed on 7 Dec 2026, once the weather at the control points had been downloaded; every number of the temporal stage was reproduced exactly.
- The app's earlier landslide rule (v0.2) flagged 3% of the landslide days. The rule that replaces it (v1.0), which uses the SIGAP-L trigger level instead of the daily rain category, flags 22% of them and 8–9% of the reference days.

**The same trigger on forecasts recorded in real time** (RQ-L4, 7 Dec 2026). Since 1 October 2026 the recorder has stored every ECMWF forecast cycle at the app's monitoring points, and since 26 September the headlines of Indonesian landslide news. The plan was locked in [`research/PROTOKOL_LONGSOR_PROSPEKTIF.md`](research/PROTOKOL_LONGSOR_PROSPEKTIF.md) before any score on an event day was compared with other days. Events are news episodes reported by at least two publishers: 109 in October and November 2026, of which 101 have reference windows (the same weekday in the same month and regency, with no landslide news). A window is the day of the first report and the day before, and the forecast is the cycle that became available about ten hours before the window starts. The full tables are in [`research/results/rq_l4_ringkasan.md`](research/results/rq_l4_ringkasan.md) (in Indonesian).

| Score | Paired AUC [95% interval] |
|---|---|
| SIGAP-L trigger score | 0.721 [0.620, 0.802] |
| Forecast rain of the day | 0.659 [0.566, 0.744] |
| App rule v1.0 (levels 0–3) | 0.634 [0.562, 0.696] |
| App rule v0.2 (levels 0–3) | 0.533 [0.498, 0.572] |
| BMKG heavy-rain warning (CEWS), 74 cases | 0.472 [0.417, 0.523] |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="research/results/rq_l4_auc_en_gelap.png">
  <img src="research/results/rq_l4_auc_en.png" alt="Dot-and-interval chart of paired AUC in two stacked panels on one axis. Top, with the forecast available 10 hours before the event window: SIGAP-L trigger 0.721, forecast rain of the day 0.659, app rule v1.0 0.634, app rule v0.2 0.533, BMKG heavy-rain warning 0.472. Bottom, the SIGAP-L trigger by when the forecast became available: 0.689 at 46 hours before the window, 0.684 at 34 hours, 0.678 at 22 hours, 0.721 at 10 hours, and 0.709 two hours into the window.">
</picture>

- Both hypotheses stated in advance are supported under both ways of clustering the cases: the trigger score is above 0.5, and the v1.0 levels separate landslide days better than the v0.2 levels (difference 0.101 [0.036, 0.158]).
- Rule v1.0 was at Waspada or higher in 45% of the event windows and 26% of the reference windows; rule v0.2 in 12% and 5%. Over all regencies and days, v1.0 is at Waspada or higher in 21% of the two-day windows and v0.2 in 4%.
- Earlier forecasts keep most of the skill: 0.68–0.69 for cycles available 22 to 46 hours before the window.
- With forecasts the trigger did better than the forecast rain of the day alone (difference 0.062 [0.006, 0.116]). This was not a hypothesis stated in advance, and the test on archived rain above did not show it.
- No difference was found between the trigger and a plain three-day rain sum on these events: the sum reaches 0.734 [0.630, 0.815], and the trigger minus the sum is −0.013 [−0.041, 0.016]. The trigger is itself a three-day rain score, and the two rank the 28,851 windows almost identically (rank correlation 0.98). So nothing here shows that the fitted form adds to the three days of rain themselves. This was computed after the results above were out, so it is exploratory, and "no difference found" is not yet a finding of equivalence.
- At the same alarm frequency the rules catch about the same number of events. Rule v1.0 is at Waspada or higher in 46 of the 101 event windows; a three-day rain sum set to fire equally often (20.9% of all windows) is at 47. The BILEWS operational thresholds, rebuilt here on the same forecast rain, fire in 10.2% of all windows and in 24 event windows; the trigger score set to that frequency is at 25. That rebuild is not an assessment of the BILEWS system itself, which runs on its own rain data.
- Version 1.1 of the protocol (13 Dec 2026) fixes these comparators, their frozen thresholds and how they will be read for the months from December on, before the December event list exists. The two hypotheses and the numbers above are unchanged. It was locked on 20 December 2026 (commit `6d3dad1a2`); the comparator tables for October–November, written by the `pembanding` step after that, are in [`research/results/rq_l4_pembanding.md`](research/results/rq_l4_pembanding.md) (in Indonesian).
- With event dates replaced by random days without news, the same procedure gives 0.498 on average over 200 runs.
- Limits: event dates and regencies come from news headlines and have not been checked by hand yet (the audit sheet is `research/results/rq_l4_audit.csv`); such errors pull the AUC towards 0.5. News coverage is uneven (59 of the 109 episodes are on Java), so the comparison is only within a regency. Rule v1.0 went live on 7 December 2026, so for these two months its levels were recomputed from the forecasts recorded at the time. The months from December on will be checked in the same way.

<a id="flood-check-rq-f"></a>
**The same check for floods** (RQ-F, 7 Dec 2026). Until v1.0 the app's flood indication was a first rule: the BMKG daily rain category times the InaRISK flood hazard class. RQ-F asks two things. Does the SIGAP-L trigger, with the coefficients and thresholds frozen on landslides and nothing refitted, also separate flood days when it is computed at the flood monitoring points from the recorded forecasts? And does a flood rule built on it (trigger level × flood hazard class) do better than the first rule? The plan was locked in [`research/PROTOKOL_BANJIR.md`](research/PROTOKOL_BANJIR.md) before any score on a flood day was compared with other days; the design, the two-day window and the forecast issue are those of RQ-L4. The recorder only began storing flood news in December, so the headlines for these two months were collected backwards from Google News and frozen in the repository (6,960 headlines). They give 115 flood episodes in 73 regency units, of which 111 have reference windows. The full tables are in [`research/results/rq_f_ringkasan.md`](research/results/rq_f_ringkasan.md) (in Indonesian).

| Score | Paired AUC [95% interval] |
|---|---|
| SIGAP-L trigger score at the flood points | 0.674 [0.565, 0.765] |
| Forecast rain of the day | 0.699 [0.605, 0.784] |
| ECMWF ensemble, 90th percentile of daily rain | 0.649 [0.551, 0.735] |
| Flood rule built on the trigger (levels 0–3); the app's rule since v1.1 | 0.596 [0.531, 0.660] |
| Flood rule until v1.0 (levels 0–3) | 0.523 [0.500, 0.548] |
| BMKG heavy-rain warning (CEWS), 82 cases | 0.495 [0.441, 0.549] |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="research/results/rq_f_auc_en_gelap.png">
  <img src="research/results/rq_f_auc_en.png" alt="Dot-and-interval chart of paired AUC for floods in two stacked panels on one axis. Top, with the forecast available 10 hours before the event window: SIGAP-L trigger at the flood points 0.674, forecast rain of the day 0.699, ECMWF ensemble 90th percentile 0.649, candidate flood rule 0.596, running flood rule 0.523, BMKG heavy-rain warning 0.495. Bottom, the SIGAP-L trigger by when the forecast became available: 0.688 at 46 hours before the window, 0.687 at 34 hours, 0.657 at 22 hours, 0.674 at 10 hours, and 0.694 two hours into the window.">
</picture>

In the chart, "candidate flood rule" is the rule built on the trigger and "running flood rule" is the rule the app ran until v1.0.

- Both hypotheses stated in advance are supported under both ways of clustering the cases: the trigger score is above 0.5 (lower bounds 0.565 and 0.579), and the levels of the rule built on it separate flood days better than the levels of the earlier rule (difference 0.074, intervals [0.015, 0.130] and [0.031, 0.119]). The protocol said beforehand what would follow, so the rule built on the trigger became the app's flood rule, v1.1.
- The earlier rule almost never fired: it was at Waspada or higher in 5% of the event windows and 1% of the reference windows, and in 0.7% of all two-day windows. The rule built on the trigger is at Waspada or higher in 53% of the event windows and 39% of the reference windows, and in 17% of all two-day windows.
- The trigger is not better than the forecast rain of the day alone (difference −0.025 [−0.082, 0.034]) or than the 90th percentile of the ECMWF ensemble (0.016 [−0.056, 0.100]). It does better than the BMKG 10-day warning (0.193 [0.070, 0.314] on 82 cases). What the test supports is replacing a rule that almost never fired, not that this trigger is the best possible flood score.
- The result is uneven. On Java the trigger reaches 0.917 [0.810, 0.980] (29 cases). On Sumatra, where 68 of the 111 cases are, it is 0.583 [0.439, 0.723], an interval that includes 0.5. For the 23 flood episodes that coincide with a landslide episode of RQ-L4 it is 0.873; without them it is 0.622 [0.493, 0.733], which again includes 0.5. Much of the signal therefore comes from the same wet spells RQ-L4 already counted, and this is not independent evidence.
- Earlier forecasts keep the skill: 0.66–0.69 for cycles available 22 to 46 hours before the window. With event dates replaced by random days without news, the same procedure gives 0.500 on average over 200 runs.
- Limits: event dates and regencies come from news headlines and have not been checked by hand yet (the audit sheet is `research/results/rq_f_audit.csv`). The backfilled news holds at most 100 headlines per query and day, and most carry a date only. Floods caused by rain upstream, in another regency, are not represented, because the score only sees rain at the regency's own flood points. The trigger was frozen on landslides; a rule calibrated for floods may do better. For these two months the levels of the new rule were recomputed from the recorded forecasts; the months from December on, when it runs in the app, will be checked in the same way.
- Version 1.1 of the flood protocol (13 Dec 2026) adds the three-day rain sum at the flood points as a comparator, read in the same way as for landslides. The BILEWS thresholds are landslide thresholds and are not used for floods. The comparator had not been computed on any flood event when that version was written. It was computed on 20 December 2026, after the version was locked (commit `ddd9b51a9`); the tables are in [`research/results/rq_f_pembanding.md`](research/results/rq_f_pembanding.md) (in Indonesian). These numbers are retrospective: the comparator and its reading were fixed before it was computed, but on data whose main results were already known.
- The three-day sum reaches 0.648 [0.551, 0.739]. No difference was found between it and the trigger (trigger minus sum 0.026 [−0.028, 0.083]) or the forecast rain of the day (sum minus one-day rain −0.051 [−0.122, 0.018]). For landslides the three-day sum did better than one-day rain (0.075 [0.006, 0.135], exploratory); for floods no such gain shows.
- At the alarm frequency of the flood rule's Waspada level (16.8% of all windows), the rule is at Waspada or higher in 59 of the 111 event windows, a three-day sum set to fire equally often in 61, and one-day rain in 50. In the reference windows the order is the same (39%, 40% and 30%), so the gap between event and reference windows is about the same for all three (0.145, 0.149 and 0.146).

<a id="heavy-rain-rq-h"></a>
**Heavy rain against station gauges** (RQ-H, 7 Dec 2026). The heavy-rain indication is the BMKG daily rain category (50, 100, 150 mm) applied to the highest forecast rain among a regency's monitoring points. Those thresholds were written for gauge rain, while the forecast is the average of a 9 km model cell. RQ-H compares the two: the 24-hour gauge rain of BMKG stations, from the SYNOP reports the recorder has stored since 10 November 2026, against the forecast cycle that was available 17 hours before the observation period started. The plan was locked in [`research/PROTOKOL_HUJAN.md`](research/PROTOKOL_HUJAN.md) before forecasts on heavy-rain days were compared with other days. Part A covers the rain days 10–30 November 2026: 1,175 station-days at 56 stations, each in its own regency, of which 46 station-days had 50 mm or more. The main measure is the AUC within a station (heavy-rain days against the other days of the same station), so that wet and dry stations are not compared with each other. The full tables are in [`research/results/rq_h_ringkasan.md`](research/results/rq_h_ringkasan.md) (in Indonesian).

| Score | AUC within station [95% interval, day clusters] | Interval, station clusters |
|---|---|---|
| Highest forecast rain among the regency's monitoring points | 0.571 [0.484, 0.653] | [0.488, 0.656] |
| Forecast rain at the monitoring point nearest the station | 0.521 [0.426, 0.610] | [0.443, 0.603] |
| Heavy-rain indication level (0–3) | 0.501 [0.486, 0.524] | [0.487, 0.523] |
| ECMWF ensemble, 90th percentile | 0.451 [0.356, 0.555] | [0.372, 0.510] |
| ECMWF ensemble, probability of 50 mm or more | 0.497 [0.439, 0.557] | [0.447, 0.551] |
| BMKG heavy-rain warning (CEWS) | 0.482 [0.456, 0.516] | [0.456, 0.500] |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="research/results/rq_h_auc_en_gelap.png">
  <img src="research/results/rq_h_auc_en.png" alt="Dot-and-interval chart of the AUC within a station for heavy-rain days at BMKG stations, 10 to 30 November 2026, in two stacked panels on one axis. Top, with the forecast available 17 hours before the rain day: highest forecast rain in the regency 0.571, nearest point 0.521, ECMWF ensemble 90th percentile 0.451, ensemble probability of 50 mm or more 0.497, the app's heavy-rain indication level 0.501, BMKG heavy-rain warning 0.482. Bottom, the highest forecast rain by when the forecast became available: 0.556 at 53 hours before the rain day, 0.583 at 41 hours, 0.546 at 29 hours, 0.571 at 17 hours, and 0.620 at 5 hours. Almost every interval includes 0.5.">
</picture>

- The hypothesis stated in advance is **not supported**. The within-station AUC is 0.571, but the lower bound of its interval is below 0.5 under both ways of clustering. With 46 events in 21 days, these data cannot show that the forecast separates heavy-rain days at a station, and cannot show that it does not.
- The running indication was almost never right. At 50 mm it fired on 15 station-days, one third as often as heavy rain was measured (frequency bias 0.33 [0.18, 0.52]). It came before 1 of the 46 events (POD 0.02), and 14 of its 15 indications were not followed by measured heavy rain (FAR 0.93).
- The forecast value that is exceeded as often as heavy rain is measured is 37.5 mm [35.0, 42.4]. It is frozen as a candidate threshold in `research/results/rq_h_ambang.json`. On the same data it gives 47 indications of which 5 are right (POD 0.11, FAR 0.89). That is not a test, and it shows that matching the frequency does not put the indication on the right days.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="research/results/rq_h_frekuensi_en_gelap.png">
  <img src="research/results/rq_h_frekuensi_en.png" alt="Line chart on a logarithmic vertical axis of the share of station-days with daily rain of at least a given amount, 10 to 30 November 2026. Gauges measured 50 mm or more on 3.9% of station-days; the highest forecast rain in the regency reached 50 mm on only 1.3%, and matches 3.9% at a threshold of 37.5 mm. Forecasts of 80 mm or more occur on 2 station-days, while gauges measured 80 mm or more on 16 and up to 161 mm.">
</picture>

- No other score did better; the ensemble scores and the BMKG 10-day warning are at or below 0.5. Three sensitivity rows have lower bounds above 0.5 under both clusterings: events of 20 mm or more (0.564 [0.516, 0.612], 159 events), the higher forecast of the day and the next day (0.584 [0.501, 0.655]), and Kalimantan (0.719 [0.527, 0.888], 10 events).
- Limits: a gauge measures one point, and the nearest monitoring point is a median of 6 km from the station (85 km at most). The observation period runs from 07:00 to 07:00 WIB, not the calendar day of the forecast. Only 56 of the 514 regencies have a station whose reports reach the international exchange. Rain of 100 mm or more was measured on 9 station-days, too few to say anything about the Siaga and Awas levels.
- Nothing changes in the app, and the heavy-rain rule stays labelled as not calibrated. The candidate threshold will be tested on the rain days of December 2026, on or after 3 January 2027, and the app threshold changes only if that test supports it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/chart-inventory-dark.svg">
  <img src="docs/images/chart-inventory-light.svg" alt="Stacked bar chart of landslide events per year from 2017 to 2025. Totals: 238, 114, 173, 676, 350, 151, 45, 129, 1. MAGMA responses stop after April 2023.">
</picture>

The inventory merges two PVMBG sources and removes duplicates (≤ 2 km and ≤ 3 days apart). The public MAGMA feed stopped after April 2023, and the field-report portal has almost nothing for 2025. That gap is why the recorder now archives landslide news and new field reports as they appear.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="research/results/peta_longsor_en_gelap.png">
  <img src="research/results/peta_longsor_en.png" alt="Three maps of Indonesia. Top: the 1,345 landslides of February 2017 to 2021 used to build the model, densest in Java and along the west coast of Sumatra. Middle: the 294 landslides of 2022 to 2025 used to test it. Bottom: the 109 news-reported episodes of October and November 2026 used to check the recorded forecasts, one dot per regency sized by its number of episodes, in 64 regencies.">
</picture>

The maps show where the landslides of the three analyses are. Most are in Java, with further clusters along the west coast of Sumatra and in South Sulawesi. The 2026 episodes come from news headlines, so they are placed at the regency and not at the slope.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/chart-forecast-layers-dark.svg">
  <img src="docs/images/chart-forecast-layers-light.svg" alt="Grid of 48 months from 2022 to 2025. Six months are not published (April, September, October, November 2023; August 2024; November 2025) and December 2025 is broken.">
</picture>

Seven of the 48 monthly forecast maps cannot be read through PVMBG's public map service. That availability gap is a finding in its own right, and those months are excluded from the analysis as stated in the protocol. BMKG CEWS has the same issue on a smaller scale: 7 of 144 dasarian are empty at the source.

### First results (RQ-L1)

Matched AUC compares each landslide with its own controls: other places in the same province at the same time (**where**), and the same place in other periods (**when**). A value of 0.5 means no better than chance. Brackets give the 95% cluster bootstrap interval.

| Official product | Tells **where** landslides happen? | Tells **when**? |
|---|---|---|
| PVMBG monthly landslide forecast (303 events) | Yes, 0.64 [0.61–0.67] | Yes, 0.56 [0.54–0.59] |
| PVMBG susceptibility map (ZKGT) | Yes, 0.66 [0.64–0.69] | No, 0.50, as expected for a map that barely changes |
| BMKG CEWS heavy-rain warnings (211–225 events) | Not shown, 0.52 [0.50–0.54] | Yes, 0.57 [0.54–0.60] |

- The monthly forecast adds timing information but **no spatial skill** over the susceptibility map it is built on: the difference is −0.021 [−0.034 to −0.009].
- The conclusions hold across all the preregistered sensitivity analyses.
- These numbers were corrected on 1 October 2026. Near zone boundaries the PVMBG map service returns two to four polygons, and the first version always used the first one, which was the wrong zone for 7% of the sampled points. Reading the polygon that actually contains each point moved the AUCs by up to 0.01 and changed no conclusion; the protocol records the before and after values.
- BMKG warnings show a clear dose-response in an EDuMaP analysis (Calvello & Piciullo 2016) over all 514 regencies and 137 dasarian. Compared with Aman, recorded landslides were 2.5 times as frequent under Waspada, 3.9 times under Siaga, and 4.6 times under Awas.
- Siaga or higher still covered only 10% of the regency-days with a recorded landslide. CEWS is a rainfall product, not a landslide warning.

Details and caveats are in [`research/results/rq_l1_ringkasan.md`](research/results/rq_l1_ringkasan.md) and [`rq_l1_edumap_cews.md`](research/results/rq_l1_edumap_cews.md). The main caveats are an incomplete event inventory, the dominance of 2022, and possible seasonal effects in the timing signal.

```mermaid
flowchart LR
  P["PROTOKOL.md<br/>committed first"] -.-> E
  I["01_inventaris.py<br/>1,884 events"] --> S["02_produk_resmi.py<br/>cases + matched controls"]
  S --> E["06_evaluasi_rq_l1.py<br/>matched AUC, TSS, bootstrap CI, EDuMaP"]
  A[("recorder archive<br/>BMKG CEWS 2022-")] --> S
  I --> H["server/data/landslides.geojson<br/>history layer in the app"]
```

## What the recorder archives

| Feed | Source | Why it is archived |
|---|---|---|
| Weather warnings (CAP 1.2) | BMKG nowcast | Disappear from the feed when they expire |
| Earthquakes (3 feeds) | BMKG | Parameters get revised after the first release |
| Volcano alert levels | MAGMA Indonesia | Only the current level is public |
| Citizen flood reports | PetaBencana.id | Reports expire from the live map |
| Heavy-rain warnings by regency | BMKG CEWS | Per dasarian, backfilled to January 2022 |
| Monthly landslide potential | PVMBG | Sampled at one point in each of the 514 regencies |
| Landslide field reports | PVMBG Portal MBG | New, changed, and removed reports are logged weekly |
| 3-day rainfall ensemble | Open-Meteo (ECMWF, 51 members) | The API keeps only 3 past days |
| Weekly disaster events | BNPB | Kept in case the service resumes |
| Landslide news headlines | Google News RSS | Independent ground truth, matched to regencies |
| Flood news headlines (since December 2026) | Google News RSS | Same use for the flood outlook. October and November 2026 were filled in afterwards from dated searches and are kept as a frozen file in `research/results/` |
| Weather station reports (SYNOP), with measured rainfall | BMKG stations through the NOAA/NWS gateway | The gateway keeps about 25 hours, and NOAA's public station archive stopped carrying Indonesian stations in August 2025 |
| SIGAP 3-day outlook, with the rain at all 3,219 monitoring points | SIGAP rules on Open-Meteo ECMWF IFS | One file per model cycle (00Z and 12Z), so every forecast is timestamped before the events and can be recomputed exactly |

GitHub runs scheduled workflows much less often than requested, about 6 times a day in practice. An external cron job therefore triggers the workflow every 15 minutes through the `workflow_dispatch` API, using a token that can only start workflow runs on this repository. The archive layout is documented in [`recorder/ARSIP_README.md`](recorder/ARSIP_README.md).

## Quick start

Use Node.js 22.12 or newer and Docker Desktop. Python 3.11 is needed only for `research/`.

```bash
docker compose up -d          # PostGIS on localhost:5433

cd server
npm install
npm run migrate               # create tables
npm run seed                  # boundaries, volcanoes, faults, landslides, hazard zones (±5 min the first time)
npm run dev                   # API on http://localhost:3000/api; first 3-day outlook ±10 min later
```

In a second terminal:

```bash
cd web
npm install
npm run dev                   # open http://localhost:5173
```

Use a regular browser (Chrome, Edge, Brave, or Firefox). VS Code's built-in browser gets HTTP 403 from the French OSM server, so the Humanitarian basemap stays blank there.

The server computes the 3-day outlook every 12 hours and skips the run after a restart if the last one is still fresh. `npm run indikasi` in `server/` runs it once on demand, for example before a demo; each run uses about a third of Open-Meteo's free daily quota.

After re-seeding the hazard zones, run `npm run export:recorder` in `server/` and commit `recorder/data/`. The recorder then computes the archived outlook on the same monitoring points as the server.

Three station lists are committed as static files and only need rebuilding when the networks change: `npm run build:stasiun` (BMKG weather stations from the WMO registry, needs the database for regency names), `npm run build:seismik` (GEOFON and GSN seismographs), and `npm run build:pasut` (tide gauges in the IOC facility), all in `server/`.

The defaults match `docker-compose.yml`. Copy `.env.example` to `.env` only if you need to change them.

The public site runs the same code on one small Azure VM with Docker Compose: PostGIS, the API with its scheduler, and Caddy for the web build and HTTPS. Setup, updates, and costs are in [`deploy/README.md`](deploy/README.md) (in Indonesian).

<details>
<summary><strong>Running the tests</strong></summary>

```bash
cd server && npm test         # unit tests
cd recorder && npm test
research/.venv/Scripts/python -m unittest discover -s research/tests
```

The server's integration tests use a separate database so development data is never touched:

```bash
docker compose exec db createdb -U sigap sigap_test      # once
cd server
TEST_DATABASE_URL=postgres://sigap:sigap@localhost:5433/sigap_test npm test
```

In PowerShell: `$env:TEST_DATABASE_URL="postgres://sigap:sigap@localhost:5433/sigap_test"; npm test`

Current counts: 222 server tests (with the integration database), 70 recorder tests, 268 research tests, and 24 tests of the latency recorder (`npm run test:skrip` in `e2e/`). One research test reproduces the worked example of the EDuMaP paper, and the landslide trigger model is tested end to end on made-up data whose coefficients are known.

End-to-end tests in [`e2e/`](e2e) run the test plan from the course proposal (scenarios P1–P8 and L1–L6) against a running app with Playwright, in Chrome, Edge, Firefox, WebKit, and two 390 px phone profiles, plus scripts for data accuracy against BMKG, MAGMA, and InaRISK and for performance (API timings and Lighthouse). Results and the defects they found are in [`docs/pengujian/README.md`](docs/pengujian/README.md) (in Indonesian).

```bash
cd e2e && npm install && npx playwright install firefox webkit
npm test && npm run akurasi && npm run kinerja   # with the API and `npm run preview` (web/) running
```

Notification latency is measured by a recorder that listens to the notification stream like a browser does. For every notification it logs the time from the server creating it to the client receiving it, corrected for the difference between the two clocks (`GET /api/time`), and separately the delay since the time stated by the source. Notifications replayed after a reconnect are logged but left out of the summary.

```bash
cd e2e
npm run latensi:server -- --menit 1440   # production server, 24 hours; results in research/results/latensi_notifikasi.csv and .md
npm run latensi:server -- --ringkas      # summary of everything recorded so far
npm run test:skrip                       # tests of the recorder itself
```

Details are in [`e2e/README.md`](e2e/README.md#latensi-notifikasi) (in Indonesian).

</details>

## API

Every endpoint returns JSON; spatial data is GeoJSON with `[lon, lat]` coordinates.

| Endpoint | Returns |
|---|---|
| `GET /api/health` | Database status and the last sync of each source |
| `GET /api/earthquakes?days=7` | BMKG earthquakes from the last 1–90 days; `&source=usgs` returns the USGS catalogue instead. Each event carries its counterpart in the other catalogue (`usgs` or `bmkg`), or `null`. USGS events also carry `pager` (impact estimate) and `ground_failure` (landslide and liquefaction estimates with overlay URLs and bounds), or `null` |
| `GET /api/volcanoes` | Volcanoes with alert level, eruption status, and VONA |
| `GET /api/earthquakes?source=emsc` | EMSC catalogue events (mostly BMKG's full catalogue) with the locating agency (`auth`) and the BMKG feed counterpart |
| `GET /api/earthquakes?source=gfz` | GFZ GEOFON catalogue events with `status`, GFZ's first publication time (`published_at`), the BMKG feed counterpart, and `mechanism` (fault type, two nodal planes, axis plunges) when computed. BMKG events carry the same mechanism in `gfz` |
| `GET /api/weather-stations` | BMKG synoptic stations that reported in the last 8 days: 24-hour rainfall up to the latest main synoptic hour (`meta.until`) with BMKG's daily category, latest weather and temperature, daily totals of the last 7 days, and the airport METAR when there is one |
| `GET /api/sea-level` | Indonesian tide gauges in the IOC facility that sent data in the last 7 days, with `active` when the last sample is under 30 minutes old |
| `GET /api/sea-level/cili` | The last 12 hours of one gauge: minutes, sea level in cm relative to the 12-hour mean, the de-tided residual in cm, and the largest residual of the last 2 hours |
| `GET /api/gdacs` | GDACS alerts for Indonesia: orange/red from 12 months, green from 7 days |
| `GET /api/river?lat=-6.25&lon=106.83` | 7-day GloFAS river discharge forecast at the nearest cell, with 2/5/20-year thresholds and levels |
| `GET /api/faults` | PuSGeN 2024 active fault segments |
| `GET /api/wilayah?tingkat=provinsi` or `kabkota` | Province or regency boundaries, simplified for display |
| `GET /api/risk?lat=-6.81&lon=107.62` | Risk profile for one point, cached 10 minutes per ±100 m cell, including the `landslide` section |
| `GET /api/rain-warnings` | Regencies under a BMKG heavy-rain warning (Waspada or higher) for the current dasarian; 502 with `reason: "sumber_menolak"` while BMKG refuses automated access and the archive has no copy |
| `GET /api/rain-warnings/summary` | The same warnings without geometry, with province and bounds, for lists |
| `GET /api/rain-now` | Time and tile URL of the latest NASA IMERG rainfall map |
| `GET /api/clouds-now` | Time and tile URL of the latest Himawari-9 infrared image whose tiles are published, plus fallback tile URLs of the previous images |
| `GET /api/outlook` | Latest SIGAP 3-day outlook: heavy rain, flood, and landslide level per regency, with reason, peak day, and worst monitoring point, plus counts per level |
| `GET /api/landslides` | Landslide history from PVMBG and MAGMA |
| `GET /api/cap` | BMKG nowcast weather warnings in force: sub-district polygons with event, severity, validity in local time, and regencies |
| `GET /api/notifications?limit=30` | Notifications from the last 24 hours (earthquakes, volcano level changes, weather warnings), newest first, and the number of live listeners |
| `GET /api/stream` | Server-Sent Events stream. Use `?after=<id>` with the newest ID in the initial list (0 for an empty list). On reconnect, `Last-Event-ID` takes precedence. Replay covers all missed notifications from the last 24 hours in batches of 50. |
| `GET /api/push/key` | The server's Web Push public key; 503 when push is not enabled on the server |
| `POST /api/push/subscriptions` | Registers or updates a browser's push subscription: the push service address and its keys, the "only around my location" choice, and the area (rounded to 0.1° by the server). Only known push service addresses are accepted. `DELETE` with `endpoint` removes it |
| `POST /api/push/test` | Sends one test message to the subscription that asks for it |
| `POST /api/push/ack` | Receipt report from the service worker, used to measure push latency |
| `GET /api/asisten` | Whether the assistant is enabled on this server, with the provider name, the model name and the question length limit |
| `POST /api/asisten` | Asks the assistant: `{"pesan": [{"peran": "pengguna", "isi": "..."}]}` with the last messages of the conversation. The answer is a Server-Sent Events stream in the same response: `status`, `rujukan` (data rows with source and time), `aksi` (move the map), `teks` (the answer), then `selesai` or `galat`. 503 without a key; 429 at the daily cap or the per-network limit |
| `GET /api/evacuation?lat=-6.22&lon=106.87` | Nearest OpenStreetMap evacuation sites and assembly points (up to 6), hospitals, clinics, police, and fire stations, each with the high hazard classes at its location (`zona_tinggi`) |
| `GET /api/evacuation-sites` | All OpenStreetMap evacuation sites and assembly points in Indonesia (about 1,600) |
| `POST /api/route` | Safe route for `{"from": {"lat", "lon"}, "to": {"lat", "lon"}, "mode"}` with mode `jalan_kaki`, `motor`, or `mobil`: candidate routes with metres per hazard class, the fastest and the suggested one, and high zones at the start or destination. At most 30 requests per 10 minutes from one IP address |
| `GET /api/geocode?q=bandung` | Regency search in the database, other places through Nominatim |
| `GET /api/time` | The server clock in UTC with milliseconds, used to measure notification latency |

### Developer API with API keys (`/api/v1`)

Other developers can read the data SIGAP stores through `/api/v1`. The documentation page with the key form is served at `/pengembang.html`, and `GET /api/v1` returns the same endpoint list as JSON.

- **Keys.** `POST /api/v1/keys` with `name`, `email`, `purpose`, and `agree: true` returns a key once. The database keeps only its SHA-256 hash. One email can hold up to three active keys. The email address is not verified.
- **Use.** Send the key in the `X-API-Key` header (or `Authorization: Bearer`). Each key has a daily quota, 5,000 requests by default, that resets at 00:00 UTC (07:00 WIB); the remaining quota is in `X-RateLimit-Remaining`, and `GET /api/v1/usage` shows the key's own usage.
- **Endpoints.** `earthquakes`, `volcanoes`, `cap`, `outlook`, `weather-stations`, `landslides`, `wilayah`, `notifications`, and `stream` (the same Server-Sent Events stream, at most three connections per key). They return exactly what the map uses. Endpoints that call outside services per request (risk check, route, river, geocode, sea level) are not exposed, so key traffic cannot use up the free quotas the app depends on.
- **Managing keys.** In `server/`: `npm run kunci -- daftar`, `npm run kunci -- cabut <prefix>`, `npm run kunci -- kuota <prefix> <per day>`.

<details>
<summary><strong>Example: the landslide section of a risk profile</strong> (Banjarnegara, 27 September 2026)</summary>

```json
{
  "potential": { "month": "2026-09", "current": true, "potensi": "Tinggi", "zkgt": "Tinggi" },
  "rain_warning": { "dasarian": { "start": "2026-09-21", "end": "2026-09-30" }, "level": 0, "label": "Aman" },
  "antecedent_rain": { "total_mm": 12.9 },
  "ensemble": { "model": "ecmwf_ifs025", "days": [{ "date": "2026-09-27", "members": 51, "median_mm": 5.8, "prob_50mm": 0 }] },
  "slope": { "degrees": 7.4, "class": { "id": "miring", "label": "Miring" } },
  "history": { "radius_km": 5, "count": 10, "nearest": { "tanggal": "2021-01-06", "distance_km": 0.4 } }
}
```

Shortened from the real response. If one source fails, only its own part carries an `error`; the rest of the profile is still returned.

</details>

## Project structure

| Path | Contents |
|---|---|
| [`server/`](server) | Express API, sync scheduler, migrations, and seeds |
| [`web/`](web) | Vite + Leaflet frontend |
| [`recorder/`](recorder) | Data recorder that runs on GitHub Actions, plus the outlook rules (`src/lib/rules.json`) shared with the server |
| [`research/`](research) | Python analysis for SIGAP-L, the preregistered protocol, and results |
| [`e2e/`](e2e) | Playwright end-to-end tests, accuracy/performance scripts for the course test plan, and the notification latency recorder; results in [`docs/pengujian/`](docs/pengujian) |
| [`docs/images/`](docs/images) | Screenshots and charts used in this README |
| [`deploy/`](deploy) | Production server: Docker Compose with PostGIS, the API, and Caddy (HTTPS) on one Azure VM |
| [`docker-compose.yml`](docker-compose.yml) | PostgreSQL 18 + PostGIS 3.6 for development |

## Data sources and attribution

| Data | Source | Terms |
|---|---|---|
| Earthquakes | [BMKG](https://data.bmkg.go.id/) | Credit BMKG as the source |
| Earthquakes (comparison) | [USGS](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) real-time GeoJSON feeds | Public domain; credit USGS |
| Earthquake impact, landslide, and liquefaction estimates | [USGS PAGER](https://earthquake.usgs.gov/data/pager/) and [USGS Ground Failure](https://earthquake.usgs.gov/data/ground-failure/), through the USGS event detail API | Public domain; credit USGS |
| Heavy-rain early warnings | [BMKG CEWS](https://cews.bmkg.go.id/) | Credit BMKG as the source |
| Nowcast weather warnings | [BMKG](https://www.bmkg.go.id/) CAP 1.2 feed (`/alerts/nowcast/id`) | Credit BMKG as the source |
| Hazard indices (point lookups, samples, and ~550 m class rasters for the outlook), active faults | [BNPB InaRISK](https://inarisk.bnpb.go.id/); PuSGeN 2024 fault model | Credit BNPB and PuSGeN |
| Volcano alert levels | [MAGMA Indonesia](https://magma.esdm.go.id/), PVMBG, Ministry of Energy and Mineral Resources | Credit PVMBG |
| Monthly landslide forecast, ZKGT, landslide events | PVMBG, Geological Agency ([Portal MBG](https://vsi.esdm.go.id/portalmbg/) and MAGMA Indonesia) | Credit PVMBG. The event history is rebuilt by `research/01_inventaris.py` without personal data |
| Plate boundaries | Bird (2003) PB2002, converted by H. Ahlenius / Nordpil | ODC-By |
| Administrative boundaries | Kepmendagri No 300.2.2-2430 of 2025, [cahyadsn/wilayah_boundaries](https://github.com/cahyadsn/wilayah_boundaries) | MIT |
| Citizen reports (research archive) | [PetaBencana.id](https://petabencana.id/) | CC BY-NC 4.0 |
| Rain forecast (also for the 3-day outlook), ensemble, elevation | [Open-Meteo](https://open-meteo.com/) (ECMWF; Copernicus DEM 90 m) | CC BY 4.0, free for non-commercial use |
| Satellite rainfall | [NASA GPM IMERG](https://gpm.nasa.gov/data/imerg) Early Run through [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api) | Open NASA data; credit NASA |
| Satellite clouds | Himawari-9 band 13 infrared, [Japan Meteorological Agency](https://www.jma.go.jp/), through NASA GIBS | Credit JMA and NASA |
| Earthquakes (comparison, including BMKG's full catalogue) | [EMSC](https://www.emsc-csem.org/) FDSN service at [seismicportal.eu](https://www.seismicportal.eu/) | Credit EMSC and the locating agency |
| Earthquakes with focal mechanisms (comparison) | [GFZ GEOFON](https://geofon.gfz.de/) FDSN event service (QuakeML); station list from the GEOFON and EarthScope FDSN station services | CC BY 4.0; credit GFZ |
| Measured rainfall and station weather | BMKG synoptic stations, SYNOP reports exchanged through WMO, read from the [NOAA/NWS telecommunication gateway](https://tgftp.nws.noaa.gov/SL.us008001/DF.an/DC.sflnd/DS.synop/); station list from [WMO OSCAR/Surface](https://oscar.wmo.int/surface/) | WMO exchange data on a public NOAA server; credit BMKG, WMO, and NOAA |
| Airport weather | METAR through the [NOAA Aviation Weather Center](https://aviationweather.gov/) Data API | Public domain; credit NOAA |
| Sea level | Indonesian tide gauges through the [IOC–UNESCO Sea Level Station Monitoring Facility](https://www.ioc-sealevelmonitoring.org/) (VLIZ) | Raw, not quality-controlled data for monitoring; credit IOC/VLIZ and the station operator |
| International disaster alerts | [GDACS](https://www.gdacs.org/) (European Commission JRC and UN OCHA) | Credit GDACS |
| River discharge forecast | [GloFAS](https://global-flood.emergency.copernicus.eu/), Copernicus Emergency Management Service, through the [Open-Meteo Flood API](https://open-meteo.com/en/docs/flood-api) | CC BY 4.0; credit Copernicus and Open-Meteo |
| Place search | [Nominatim](https://nominatim.org/), © OpenStreetMap contributors | ODbL; at most 1 request per second, no autocomplete |
| Evacuation sites and facilities | © OpenStreetMap contributors, one national [Overpass API](https://overpass-api.de/) query a week | ODbL |
| Safe routes | [Valhalla](https://valhalla1.openstreetmap.de/) and [OSRM](https://routing.openstreetmap.de/) on FOSSGIS servers, on OpenStreetMap data | ODbL data; FOSSGIS fair use (light, non-commercial load) |
| Basemaps | Esri; © OpenStreetMap contributors (ODbL); Humanitarian OpenStreetMap Team; OpenTopoMap | CC-BY-SA for OpenTopoMap |

Portal MBG and CEWS endpoints are internal site APIs, not documented services. SIGAP sends an identifying User-Agent, keeps request rates low, and caches every response.

---

<sub>Built at Telkom University for ACK4LBB3 Web-Based Mapping Technology. Screenshots and charts use real data captured on 27 September 2026.</sub>
