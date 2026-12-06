# Full Moon Theatre Planning

This repository includes a Jupyter notebook to help planning the Full Moon Theatre events.

## Prerequisites

* [Python 3.x](https://www.python.org/)
* [Pip](https://pypi.org/project/pip/) python package installer

## Dependencies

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

Navigate to the `Full_Moon_Theatre_Planning.ipynb` notebook. Tweak and execute as needed for your project.

The overlay images for the fisheye projection are stored in the `img` folder.

## Web Application

A zero-dependency web application inspired by the planning notebook is available in the `web/` directory.

### Features

* **World Address Search**: Geocode any address, city, or venue worldwide via OpenStreetMap Nominatim, enter direct `lat, lon` coordinates, use browser geolocation, or pick from notebook venue presets.
* **Next Two Years of Full Moons**: Interactive table listing exact Full Moon date/time, day of week, azimuth/altitude, highest Moon culmination time/azimuth/altitude, phase emoji, and Supermoon/Micromoon indicators (with CSV export).
* **7-Day Polar Moon Path Diagram (&minus;3d to +3d)**: Selecting any Full Moon row plots the Moon's path from 3 days before through 3 days after at 10-minute intervals, clearly marking the exact Full Moon event (luminous beacon, crosshair &amp; callout) and highest culmination, with interactive tooltips, hourly/daily coloring, Rhino orthogonal versors, optional horizontally-flipped fisheye sky overlay, and PNG export.

### Running Locally

Serve the repository root with Python's built-in HTTP server (no external dependencies required):

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000/web/](http://localhost:8000/web/) in your browser.
