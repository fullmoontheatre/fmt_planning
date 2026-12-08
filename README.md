# Full Moon Theatre Planning

This repository includes a Jupyter notebook and a web application to help planning the Full Moon Theatre events.

## Prerequisites

For the Jupyter Notebook:

* [Python 3.x](https://www.python.org/)
* [Pip](https://pypi.org/project/pip/) python package installer

## Dependencies

For the Jupyter Notebook: 

* [Jupyter](https://jupyter.org/) Notebook
* geopy
* pylunar
* pandas
* matplotlib
* numpy

## Installation

1. Install [Python 3.x](https://www.python.org/) (it might already be installed in your operating system)
2. Install the [pip](https://pypi.org/project/pip/) python package installer
3. Use `pip` to install the dependencies

On unix systems, such as Linux or MacOS:

```
python3 -m pip install -r requirements.txt
```

On Windows systems:

```
py -m pip install -r requirements.txt
```

## Use

From the command-line, launch Jupiter Notebook.

On unix systems, such as Linux or MacOS:

```
python3 -m jupyter
```

On Windows systems:

```
py -m jupyter
```

Navigate to `notebook/Full_Moon_Theatre_Planning.ipynb`. Tweak the settings cell (preset, address or coordinates, start date, timezone/Auto-DST, Dark/Light theme, color scale) and execute as needed for your project.

The overlay images for the fisheye projection are stored in the `img` folder.

## Web Application

The web application does not have any dependency.

### Features

* **World Address Search & SVG World Map**: Geocode any address, city, or venue worldwide via OpenStreetMap Nominatim, edit decimal latitude/longitude directly, use browser geolocation, or pick from the 7 curated venue presets on an interactive Natural Earth SVG world map with continent zoom.
* **Automatic Daylight Saving Time (DST)**: Automatically resolves IANA timezones, adjusts every event to DST, displays live DST status, and annotates any DST clock-change transition falling inside the 7-day Moon Path window.
* **Next Two Years of Full Moons**: Interactive table listing exact Full Moon date/time, day of week, traditional Full Moon name (*Wolf Moon* through *Cold Moon*, plus *Harvest Moon* & *Blue Moon*), azimuth/altitude, highest Moon culmination, distance, Supermoon/Micromoon tags, and phase emoji (with CSV export).
* **7-Day Polar Moon Path Diagram (&minus;3d to +3d)**: Plots the Moon's path from 3 days before through 3 days after at 10-minute intervals using a Night (shades of yellow) / Day (shades of blue) altitude color scale (or Color by Day), clearly marking the exact Full Moon event outside the sky dome, highest culmination, DST transitions, Rhino orthogonal versors, optional horizontally-flipped fisheye sky overlay, switchable Dark / Light mode, and PNG export.
* **Comprehensive Report Exports**: Export the complete 2-year table plus every Full Moon's 7-day Moon Path Diagram to **PDF**, **PowerPoint (`.pptx`)**, or **Google Slides** (available in both the web app and the Jupyter notebook).

### Running Locally

Serve the repository root with Python's built-in HTTP server (no external dependencies required):

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000/](http://localhost:8000/) in your browser.
