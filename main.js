const socket = io(); 
const map = new ol.Map({
  target: 'map',
  layers: [ new ol.layer.Tile({ source: new ol.source.OSM() }) ],
  view: new ol.View({
    center: ol.proj.fromLonLat([0, 20]),
    zoom: 4,
    minZoom: 2,
    maxZoom: 20
  })
});

const pixelSource = new ol.source.Vector();
const pixelLayer = new ol.layer.Vector({ source: pixelSource });
map.addLayer(pixelLayer);

const cellSize = 10;
const COLORS = [
  '#6D001A', '#BE0039', '#FF4500', '#FFA800', '#FFD635', '#FFF8B8',
  '#00A368', '#00CC78', '#7EED56', '#00756F', '#009EAA', '#00CCC0',
  '#2450A4', '#3690EA', '#51E9F4', '#493AC1', '#6A5CFF', '#94B3FF',
  '#811E9F', '#B44AC0', '#E4ABFF', '#DE107F', '#FF3881', '#FF99AA',
  '#6D482F', '#9C6926', '#FFB470', '#000000', '#515252', '#898D90', '#D4D7D9', '#FFFFFF'
];

const COLOR_NAMES = [
  'Dark Red', 'Red', 'Orange Red', 'Orange', 'Yellow', 'Light Yellow',
  'Dark Green', 'Green', 'Light Green', 'Teal', 'Cyan', 'Light Cyan',
  'Dark Blue', 'Blue', 'Light Blue', 'Indigo', 'Violet', 'Light Violet',
  'Dark Purple', 'Purple', 'Light Purple', 'Magenta', 'Pink', 'Light Pink',
  'Brown', 'Tan', 'Peach', 'Black', 'Dark Gray', 'Gray', 'Light Gray', 'White'
];

let selectedColor = COLORS[0];
let drawMode = false;
let isDrawing = false;
let isErasing = false;

function snapToGrid(coord, size) {
  const snappedX = Math.floor(coord[0] / size) * size;
  const snappedY = Math.floor(coord[1] / size) * size;
  return [snappedX, snappedY];
}

function AddPixel(coord, color) {
  const snapped = snapToGrid(coord, cellSize);
  socket.emit('draw_pixel', { x: snapped[0], y: snapped[1], color });
}

function ErasePixel(coord) {
  const snapped = snapToGrid(coord, cellSize);
  socket.emit('erase_pixel', { x: snapped[0], y: snapped[1] });
}

const noteSource = new ol.source.Vector();
const noteLayer = new ol.layer.Vector({
    source: noteSource,
    style: feature => {
        const message = feature.get('message');
        const point = feature.getGeometry().getCoordinates();
        const triangleYOffset = -3;
        const textStyle = new ol.style.Style({
            geometry: feature.getGeometry(),
            text: new ol.style.Text({
                text: message,
                font: 'bold 13px "Segoe UI", Arial, sans-serif',
                fill: new ol.style.Fill({ color: '#fff' }),
                stroke: new ol.style.Stroke({ color: '#222', width: 3 }),
                overflow: true
            })
        });
        const triangleStyle = new ol.style.Style({
            geometry: new ol.geom.Point([point[0], point[1] + triangleYOffset]),
            image: new ol.style.RegularShape({
                points: 3,
                radius: 6,
                radius2: 3,
                angle: Math.PI,
                fill: new ol.style.Fill({ color: '#222' }),
                stroke: new ol.style.Stroke({ color: '#fff', width: 1 })
            })
        });
        return [textStyle, triangleStyle];
    }
});

map.addLayer(noteLayer);

function addNote(coord, message) {
  const snapped = snapToGrid(coord, cellSize);
  removeNote(snapped);
  const feature = new ol.Feature({
    geometry: new ol.geom.Point([snapped[0] + cellSize/2, snapped[1] + cellSize/2]),
    message: message
  });
  noteSource.addFeature(feature);
}

function removeNote(coord) {
  const snapped = snapToGrid(coord, cellSize);
  const toRemove = noteSource.getFeatures().find(f => {
    const c = f.getGeometry().getCoordinates();
    return (
      Math.abs(c[0] - (snapped[0] + cellSize/2)) < 1e-6 &&
      Math.abs(c[1] - (snapped[1] + cellSize/2)) < 1e-6
    );
  });
  if (toRemove) noteSource.removeFeature(toRemove);
}


let currentUser = null;
function showLoginButton(show) {
  document.getElementById('login').style.display = show ? '' : 'none';
}
function showDrawButton(show) {
  document.getElementById('drawbutton').style.display = show ? '' : 'none';
}

async function requireLogin() {
  while (true) {
    let username = prompt('Username:');
    if (!username) return false;
    let password = prompt('Password:');
    if (!password) continue;
    try {
      let res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      if (res.ok) {
        let data = await res.json();
        currentUser = username;
        if (data.registered) {
          alert('Account created and logged in!');
        } else {
          alert('Login successful!');
        }
        return true;
      } else {
        let data = await res.json();
        alert(data.error || 'Login failed.');
        continue;
      }
    } catch (e) {
      alert('Network error.');
      continue;
    }
  }
}

function checkLoginOnLoad() {
  showLoginButton(true);
  showDrawButton(false);
}
document.getElementById('login').onclick = async function() {
  if (await requireLogin()) {
    showLoginButton(false);
    showDrawButton(true);
  }
};
checkLoginOnLoad();

function canDraw() {
  return !!currentUser;
}

const colorPicker = document.getElementById('colorPicker');
const pickerOpen = document.getElementById('pickerOpen');
let colorPickerOpen = false;
function setColorPickerOpen(open) {
  colorPickerOpen = open;
  if (open) {
    colorPicker.classList.add('open');
    colorPicker.classList.remove('closed');
  } else {
    colorPicker.classList.remove('open');
    colorPicker.classList.add('closed');
  }
}
pickerOpen.onclick = function() {
  setColorPickerOpen(!colorPickerOpen);
};

function enableDrawMode() {
  drawMode = true;
  setColorPickerOpen(true);
  colorPicker.style.display = 'block';
  map.getInteractions().forEach(i => i.setActive(false));
  map.getTargetElement().style.cursor = 'crosshair';
}

function disableDrawMode() {
  drawMode = false;
  colorPicker.style.display = 'none';
  setColorPickerOpen(false);
  map.getInteractions().forEach(i => i.setActive(true));
  map.getTargetElement().style.cursor = '';
  if (indicatorFeature) {
    pixelSource.removeFeature(indicatorFeature);
    indicatorFeature = null;
  }
}

function enableDrawMode() {
  drawMode = true;
  document.getElementById('colorPicker').style.display = 'block';
  map.getInteractions().forEach(i => i.setActive(false));
  map.getTargetElement().style.cursor = 'crosshair';
}
function disableDrawMode() {
  drawMode = false;
  document.getElementById('colorPicker').style.display = 'none';
  map.getInteractions().forEach(i => i.setActive(true));
  map.getTargetElement().style.cursor = '';
}

document.getElementById('drawbutton').onclick = function() {
  if (!canDraw()) {
    alert('You must be logged in to draw!');
    return;
  }
  if (!drawMode) enableDrawMode();
  else disableDrawMode();
};

function renderColorPicker() {
  const container = document.getElementById('pickerSVG');
  container.innerHTML = '';
  const gridCols = 8;
  const swatchSize = 16;
  const swatchGap = 8;
  const grid = document.createElement('div');
  grid.style.display = 'grid';
  grid.style.gridTemplateColumns = `repeat(${gridCols}, ${swatchSize}px)`;
  grid.style.gap = swatchGap + 'px';
  grid.style.justifyContent = 'center';
  grid.style.background = '#f4f4f4';
  grid.style.padding = '16px';

  COLORS.forEach((color, i) => {
    const swatch = document.createElement('div');
    swatch.style.width = swatch.style.height = swatchSize + 'px';
    swatch.style.background = color;
    swatch.style.border = color === selectedColor ? '2px solid #FFD600' : '2px solid #bbb';
    swatch.style.cursor = 'pointer';
    swatch.title = COLOR_NAMES[i] || color;
    swatch.onclick = () => {
      selectedColor = color;
      renderColorPicker();
    };
    grid.appendChild(swatch);
  });
  container.appendChild(grid);
  const swatch = document.getElementById('selectedColorSwatch');
  swatch.style.background = selectedColor;
  swatch.style.borderColor = selectedColor === '#FFFFFF' ? '#bbb' : '#888';
  const idx = COLORS.indexOf(selectedColor);
  document.getElementById('selectedColorName').textContent =
    idx >= 0 ? COLOR_NAMES[idx] + ' (' + selectedColor.toUpperCase() + ')' : selectedColor.toUpperCase();
}
renderColorPicker();

let indicatorFeature = null;
function updateIndicator(coord) {
  if (!drawMode) {
    if (indicatorFeature) {
      pixelSource.removeFeature(indicatorFeature);
      indicatorFeature = null;
    }
    return;
  }
  const snapped = snapToGrid(coord, cellSize);
  if (indicatorFeature) pixelSource.removeFeature(indicatorFeature);
  const square = new ol.geom.Polygon([[
    [snapped[0], snapped[1]],
    [snapped[0] + cellSize, snapped[1]],
    [snapped[0] + cellSize, snapped[1] + cellSize],
    [snapped[0], snapped[1] + cellSize],
    [snapped[0], snapped[1]]
  ]]);
  indicatorFeature = new ol.Feature(square);
  indicatorFeature.setStyle(new ol.style.Style({
    fill: new ol.style.Fill({ color: selectedColor + '55' }),
    stroke: new ol.style.Stroke({ color: '#222', width: 1 })
  }));
  pixelSource.addFeature(indicatorFeature);
}

socket.on('draw_pixel', ({ x, y, color }) => {
  drawPixel(x, y, color);
});

socket.on('erase_pixel', ({ x, y }) => {
  removePixel(x, y);
});

socket.on('add_note', ({ x, y, message }) => {
  addNote([x, y], message);
});
socket.on('remove_note', ({ x, y }) => {
  removeNote([x, y]);
});
socket.on('init', ({ pixels, notes }) => {
  for (const key in pixels) {
    const [x, y] = key.split(',').map(Number);
    drawPixel(x, y, pixels[key]);
  }
  for (const key in notes) {
    const [x, y] = key.split(',').map(Number);
    addNote([x, y], notes[key].message);
  }
});

function drawPixel(x, y, color, user) {
    const toRemove = pixelSource.getFeatures().find(f => {
        const c = f.getGeometry().getCoordinates()[0][0];
        return Math.abs(c[0] - x) < 1e-6 && Math.abs(c[1] - y) < 1e-6;
    });
    if (toRemove) pixelSource.removeFeature(toRemove);
    const square = new ol.geom.Polygon([[ 
        [x, y],
        [x + cellSize, y],
        [x + cellSize, y + cellSize],
        [x, y + cellSize],
        [x, y]
    ]]);
    const feature = new ol.Feature(square);
    feature.set('user', user || 'unknown');
    feature.set('x', x);
    feature.set('y', y);
    feature.setStyle(new ol.style.Style({
        fill: new ol.style.Fill({ color }),
        stroke: new ol.style.Stroke({ color, width: 1 })
    }));
    pixelSource.addFeature(feature);
}


function removePixel(x, y) {
  const toRemove = pixelSource.getFeatures().find(f => {
    const c = f.getGeometry().getCoordinates()[0][0];
    return Math.abs(c[0] - x) < 1e-6 && Math.abs(c[1] - y) < 1e-6;
  });
  if (toRemove) pixelSource.removeFeature(toRemove);
}

map.on('pointerdown', function(event) {
  if (!drawMode || !canDraw()) return;
  event.originalEvent.preventDefault();
  isDrawing = event.originalEvent.button === 0;
  isErasing = event.originalEvent.button === 2;
  if (isDrawing) AddPixel(event.coordinate, selectedColor);
  if (isErasing) ErasePixel(event.coordinate);
});
map.on('pointerup', function(event) {
  if (!drawMode) return;
  isDrawing = false;
  isErasing = false;
});
map.on('pointermove', function(event) {
  if (!drawMode || !canDraw()) return;
  updateIndicator(event.coordinate);
  if (isDrawing) AddPixel(event.coordinate, selectedColor);
  if (isErasing) ErasePixel(event.coordinate);
});
map.getViewport().addEventListener('mouseleave', function() {
  if (indicatorFeature) {
    pixelSource.removeFeature(indicatorFeature);
    indicatorFeature = null;
  }
});
document.getElementById('colorPicker').addEventListener('mousemove', function(e) {
  if (!drawMode) return;
  if (indicatorFeature) {
    pixelSource.removeFeature(indicatorFeature);
    indicatorFeature = null;
  }
});
map.on('pointermove', function(event) {
  if (!drawMode) return;
  updateIndicator(event.coordinate);
});
function disableDrawMode() {
  drawMode = false;
  document.getElementById('colorPicker').style.display = 'none';
  map.getInteractions().forEach(i => i.setActive(true));
  map.getTargetElement().style.cursor = '';
  if (indicatorFeature) {
    pixelSource.removeFeature(indicatorFeature);
    indicatorFeature = null;
  }
}
map.getTargetElement().addEventListener('contextmenu', function(e) {
  if (drawMode) e.preventDefault();
});

map.on('click', function(event) {
  if (drawMode) return;
  if (event.originalEvent.shiftKey) {
    const message = prompt("Leave a note:");
    if (message) {
      const snapped = snapToGrid(event.coordinate, cellSize);
      socket.emit('add_note', { x: snapped[0], y: snapped[1], message });
    }
  }
});

const minZoom = 10; 
const minNoteZoom = 18;
map.getView().on('change:resolution', () => {
  const zoom = map.getView().getZoom();
  pixelLayer.setVisible(zoom >= minZoom);
  noteLayer.setVisible(zoom >= minNoteZoom);
});