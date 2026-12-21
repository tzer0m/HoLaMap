(async function () {
    const svgNs = 'http://www.w3.org/2000/svg';
    const container = document.getElementById('map');
    const details = document.getElementById('details');
    const tabs = document.getElementById('view-tabs');
    const colours = { 'port-wan': '#1e88c8', 'port-1000': '#4a8a1c', 'port-100': '#e6c229', 'port-10': '#e67e22', 'port-down': '#7b8794', 'wifi': '#9b6bd1', 'zigbee': '#2bb5a8' };
    const darkText = ['port-100', 'port-down'];
    // Cables are drawn in a darker shade of their speed colour, and PoE cables in the full colour so they stand out.
    const darken = hex => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.substr(i, 2), 16) * 0.65).toString(16).padStart(2, '0')).join('');
    const cableColour = edge => edge.poE ? colours[edge.style] ?? '#7b8794' : darken(colours[edge.style] ?? '#7b8794');
    const portSize = 16;
    const portGap = 4;
    const padding = 12;
    const cornerRadius = 6;
    const gridCell = 40;
    const groupGap = 80;
    const groupPadding = 12;
    const titleHeight = 32;
    const roomHeader = 28;
    const roomPadding = 12;
    const chipHeight = 24;
    const laneGap = 10;
    const stackGap = 8;
    // Room at the right of a public service's chip for its globe.
    const globeSpace = 14;
    // The All view's device cards: the space above the device at the top of its card, the gap between the device and its services,
    // and the height of a device's title in a rack's card.
    const cardTop = 10;
    const serviceBoxGap = 4;
    const serviceTitleHeight = 22;
    const defaultDetails = details.textContent;

    const response = await fetch(container.dataset.graphUrl);
    const raw = await response.json();
    const portsById = new Map(raw.nodes.flatMap(node => node.ports.map(port => [port.id, port])));
    const roomsById = new Map(raw.floors.flatMap(floor => floor.rooms.map(room => [room.id, room])));
    const rawById = new Map(raw.nodes.map(node => [node.id, node]));
    const rackOf = new Map(raw.nodes.filter(node => node.rack).map(node => [node.id, node.rack]));

    // The All and Floor Plan views draw each rack as one block in place of its devices. Links between devices in the same rack are hidden.
    const collapsed = {
        ...raw,
        nodes: [...raw.nodes.filter(node => !node.rack), ...raw.racks.map(rack => ({ id: rack.id, label: rack.name, kind: 'rack', detail: rack.detail, room: rack.room, rack: '', online: rack.online, ports: [] }))],
        edges: raw.edges.filter(edge => !rackOf.get(edge.source) || rackOf.get(edge.source) !== rackOf.get(edge.target)).map(edge => {
            const fromRack = rackOf.get(edge.source);
            const toRack = rackOf.get(edge.target);
            if (!fromRack && !toRack) {
                return edge;
            }
            const fromPort = portsById.get(edge.sourcePort);
            const toPort = portsById.get(edge.targetPort);
            return { ...edge, source: fromRack ?? edge.source, target: toRack ?? edge.target, sourcePort: fromRack ? '' : edge.sourcePort, targetPort: toRack ? '' : edge.targetPort, label: `${rawById.get(edge.source).label}${fromPort ? ` Port ${fromPort.index}` : ''} → ${rawById.get(edge.target).label}${toPort ? ` Port ${toPort.index}` : ''}` };
        })
    };

    // What the current view is drawing, and the lookups built from it.
    let graph = raw;
    let nodesById = null;
    let sources = null;
    let incoming = null;
    let uplinkPortIds = null;
    const useView = data => {
        graph = data;
        nodesById = new Map(graph.nodes.map(node => [node.id, node]));
        sources = new Set(graph.edges.map(edge => edge.source));
        incoming = new Map();
        graph.edges.filter(edge => edge.source !== edge.target).forEach(edge => incoming.set(edge.target, [...(incoming.get(edge.target) ?? []), edge]));
        // Ports a device is fed from are drawn on its top edge so the incoming line plugs straight into them.
        uplinkPortIds = new Set(graph.edges.filter(edge => edge.targetPort && edge.source !== edge.target).map(edge => edge.targetPort));
    };
    const roundUp = (value, to) => Math.ceil(value / to) * to;

    // Measure names with the same font the labels are drawn in, remembering each one since the same names are measured over and over.
    const measure = document.createElement('canvas').getContext('2d');
    const fontFamily = getComputedStyle(container).fontFamily;
    const widths = new Map();
    const textWidth = (text, bold) => {
        const key = `${bold ? 1 : 0}${text}`;
        if (!widths.has(key)) {
            measure.font = `${bold ? 600 : 400} 12px ${fontFamily}`;
            widths.set(key, measure.measureText(text).width);
        }
        return widths.get(key);
    };
    const isInfrastructure = node => ['gateway', 'switch', 'accesspoint', 'rack', 'coordinator', 'router'].includes(node.kind);

    // Size each device to fit its name and a row of port squares along the bottom.
    const sizeOf = node => {
        const portsWidth = node.ports.length * (portSize + portGap) - portGap + padding * 2;
        // Racks are square so they stand out, and wide enough for a connection point per cable along each edge.
        if (node.kind === 'rack') {
            const cables = Math.max(graph.edges.filter(edge => edge.target === node.id).length, graph.edges.filter(edge => edge.source === node.id).length);
            const side = roundUp(Math.max(textWidth(node.label, true) + 32, cables * 10 + 20, 96), 8);
            return { width: side, height: side };
        }
        return { width: roundUp(Math.max(textWidth(node.label, isInfrastructure(node)) + 28, node.ports.length ? portsWidth : 0), 8), height: node.ports.length ? 44 : 32 };
    };

    const portY = (port, height) => uplinkPortIds.has(port.id) ? -portSize : height;
    const portX = index => padding + index * (portSize + portGap);

    // SVG helpers.
    const create = (name, attributes, parent) => {
        const element = document.createElementNS(svgNs, name);
        Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
        if (parent) {
            parent.appendChild(element);
        }
        return element;
    };

    const roundedPath = points => {
        let path = `M ${points[0].x} ${points[0].y}`;
        for (let i = 1; i < points.length - 1; i++) {
            const previous = points[i - 1];
            const current = points[i];
            const next = points[i + 1];
            const inLength = Math.hypot(current.x - previous.x, current.y - previous.y);
            const outLength = Math.hypot(next.x - current.x, next.y - current.y);
            const radius = Math.min(cornerRadius, inLength / 2, outLength / 2);
            const start = { x: current.x - (current.x - previous.x) / inLength * radius, y: current.y - (current.y - previous.y) / inLength * radius };
            const end = { x: current.x + (next.x - current.x) / outLength * radius, y: current.y + (next.y - current.y) / outLength * radius };
            path += ` L ${start.x} ${start.y} Q ${current.x} ${current.y} ${end.x} ${end.y}`;
        }
        const last = points[points.length - 1];
        return path + ` L ${last.x} ${last.y}`;
    };

    // A line with rounded corners like a plain cable, and a pattern along each straight run between them.
    // Each run keeps a short plain stretch at the line's ends and a shorter one before each corner, and a run too short for the pattern stays plain, so the corners stay clean.
    // The pattern sits on a grid fixed to the map rather than to the line, so lines sharing a stretch, like Wi-Fi from one AP, draw exactly the same pattern there.
    // Only runs going up and down get it. The maps run top to bottom, so the runs across are where lines share a track and branch off one by one,
    // and a pattern there clashes with every branch. The runs down are each line's own.
    const calmLength = 4;
    const cornerCalm = 2;
    const gridRun = (from, to, step, calmFrom, calmTo) => {
        if (Math.abs(to.x - from.x) >= 0.5) {
            return null;
        }
        const [a, b] = [from.y, to.y];
        const fixed = from.x;
        const [low, high] = a <= b ? [calmFrom, calmTo] : [calmTo, calmFrom];
        const first = Math.ceil((Math.min(a, b) + low) / step);
        const last = Math.floor((Math.max(a, b) - high) / step);
        const marks = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
        return { marks: a <= b ? marks : marks.reverse(), at: (mark, offset) => ({ x: fixed + offset, y: mark * step }) };
    };
    const even = mark => ((mark % 2) + 2) % 2 === 0;
    const patternedPath = (points, pattern) => {
        const corners = points.map((current, index) => {
            if (index === 0 || index === points.length - 1) {
                return { start: current, end: current };
            }
            const previous = points[index - 1];
            const next = points[index + 1];
            const inLength = Math.hypot(current.x - previous.x, current.y - previous.y);
            const outLength = Math.hypot(next.x - current.x, next.y - current.y);
            const radius = Math.min(cornerRadius, inLength / 2, outLength / 2);
            return { start: { x: current.x - (current.x - previous.x) / inLength * radius, y: current.y - (current.y - previous.y) / inLength * radius }, end: { x: current.x + (next.x - current.x) / outLength * radius, y: current.y + (next.y - current.y) / outLength * radius }, at: current };
        });
        let path = `M ${points[0].x} ${points[0].y}`;
        for (let i = 1; i < points.length; i++) {
            const from = corners[i - 1].end;
            const to = corners[i].start;
            const length = Math.hypot(to.x - from.x, to.y - from.y);
            if (length > 0) {
                path += pattern(from, to, i === 1 ? calmLength : cornerCalm, i === points.length - 1 ? calmLength : cornerCalm) + ` L ${to.x} ${to.y}`;
            }
            if (corners[i].at) {
                path += ` Q ${corners[i].at.x} ${corners[i].at.y} ${corners[i].end.x} ${corners[i].end.y}`;
            }
        }
        return path;
    };

    // A subtle zigzag along each straight run, used for lines carrying PoE.
    const zigzagPath = points => patternedPath(points, (from, to, calmFrom, calmTo) => {
        const amplitude = 1.5;
        const run = gridRun(from, to, 3, calmFrom, calmTo);
        if (!run || run.marks.length < 5) {
            return '';
        }
        return run.marks.map((mark, index) => {
            const point = run.at(mark, index === 0 || index === run.marks.length - 1 ? 0 : even(mark) ? -amplitude : amplitude);
            return ` L ${point.x} ${point.y}`;
        }).join('');
    });

    // A line remembers the corners it was drawn through, or points along its curve, so crossings with other lines can be found later.
    const traced = (element, points) => {
        element.traced = points;
        return element;
    };
    const curvePoints = (from, controlA, controlB, to) => Array.from({ length: 33 }, (_, index) => {
        const t = index / 32;
        const u = 1 - t;
        return { x: u * u * u * from.x + 3 * u * u * t * controlA.x + 3 * u * t * t * controlB.x + t * t * t * to.x, y: u * u * u * from.y + 3 * u * u * t * controlA.y + 3 * u * t * t * controlB.y + t * t * t * to.y };
    });

    // Drops repeated and collinear points so the path builders only see real corners.
    const tidy = points => {
        const distinct = points.filter((point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
        return distinct.filter((point, index) => {
            if (index === 0 || index === distinct.length - 1) {
                return true;
            }
            const before = distinct[index - 1];
            const after = distinct[index + 1];
            return !((before.x === point.x && point.x === after.x) || (before.y === point.y && point.y === after.y));
        });
    };

    // Clicking a rack opens a drawing of the rack and its cables over the map, leaving the details pane beside it.
    // Clicking a device, port or cable in the drawing shows its details there, and following a link from the details closes the drawing.
    const rackDialog = document.getElementById('rack-dialog');
    const openRack = id => {
        const rack = raw.racks.find(item => item.id === id);
        rackDialog.querySelector('[data-title]').textContent = rack.name;
        rackDialog.querySelector('[data-edit]').href = rackDialog.dataset.rackUrl.replace(/0$/, id.substring(1));
        window.RackMap.draw(rackDialog.querySelector('[data-body]'), raw, id, pick => {
            if (pick.edge) {
                showEdge(pick.edge);
            } else if (pick.port && portsById.has(pick.port)) {
                showPort(pick.node, pick.port);
            } else if (rawById.has(pick.node)) {
                showDevice(pick.node);
            }
        });
        rackDialog.show();
    };
    rackDialog.querySelector('[data-close]').addEventListener('click', () => rackDialog.close());
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && rackDialog.open) {
            rackDialog.close();
        }
    });

    // The details box: a heading with badges, then labelled rows and lists for whatever was clicked.
    const rawEdgesById = new Map(raw.edges.map(edge => [edge.id, edge]));
    const token = document.querySelector('input[name="__RequestVerificationToken"]')?.value ?? '';
    const kindNames = { gateway: 'Gateway', switch: 'Switch', accesspoint: 'Access Point', client: 'Client', rack: 'Rack' };
    const element = (tag, className, text) => {
        const item = document.createElement(tag);
        if (className) {
            item.className = className;
        }
        if (text !== undefined && text !== null) {
            item.textContent = text;
        }
        return item;
    };
    const button = (text, onClick, className) => {
        const item = element('button', className ?? 'details-link', text);
        item.type = 'button';
        item.addEventListener('click', onClick);
        return item;
    };
    const heading = (title, badges) => {
        details.replaceChildren();
        const head = element('div', 'details-head');
        head.append(element('strong', null, title));
        const tags = element('div', 'details-badges');
        badges.filter(badge => badge).forEach(([text, className]) => tags.append(element('span', `details-badge ${className ?? ''}`, text)));
        head.append(tags);
        details.append(head);
    };
    const section = title => {
        const part = element('section', 'details-section');
        if (title) {
            part.append(element('h3', null, title));
        }
        details.append(part);
        return part;
    };
    const rows = (parent, pairs) => {
        const list = element('dl', 'details-rows');
        pairs.filter(([, value]) => value !== null && value !== undefined && value !== '').forEach(([label, value]) => {
            list.append(element('dt', null, label));
            const cell = element('dd');
            if (value instanceof Node) {
                cell.append(value);
            } else {
                cell.textContent = value;
            }
            list.append(cell);
        });
        parent.append(list);
    };
    const copyable = text => {
        const wrap = element('span', 'details-copy', text);
        const copy = button('Copy', () => navigator.clipboard?.writeText(text).then(() => {
            copy.textContent = 'Copied';
            setTimeout(() => copy.textContent = 'Copy', 1200);
        }), 'details-mini');
        wrap.append(copy);
        return wrap;
    };
    const post = async (url, values) => {
        const response = await fetch(url, { method: 'POST', headers: { RequestVerificationToken: token }, body: new URLSearchParams(values) });
        if (!response.ok) {
            throw new Error(`Saving failed: ${response.status}`);
        }
    };
    const speedText = port => !port ? '' : !port.up ? 'Down' : port.speed >= 1000 ? `${port.speed / 1000} Gbps` : port.speed ? `${port.speed} Mbps` : 'Up';
    const poeText = port => port?.poEPower ? `${port.poEPower.toFixed(1)} W` : port?.poECapable ? 'Available' : '';
    const vlanText = port => port ? [port.network ? `${port.network} (Untagged)` : null, ...(port.tagged ?? []).map(name => `${name} (Tagged)`)].filter(part => part).join(', ') : '';
    const endText = (nodeId, portId) => {
        const port = portsById.get(portId);
        return `${rawById.get(nodeId)?.label ?? 'Unknown'}${port ? ` Port ${port.index}` : ''}`;
    };
    // A device that isn't drawn on its own here, like one inside a rack block, is followed to the Network view. A rack is followed to the Floor Plan.
    const deviceButton = nodeId => button(rawById.get(nodeId)?.label ?? raw.racks.find(rack => rack.id === nodeId)?.name ?? 'Unknown', () => follow(nodeId.startsWith('k') ? 'floorplan' : 'network', 'node', nodeId, () => showDevice(nodeId), () => focusNode(nodeId)));
    // A cable bundled into a trunk arc on the Floor Plan is followed to the Network view, and a Zigbee link to the Zigbee view.
    const edgeButton = (edge, text) => button(text, () => follow(edge.id.startsWith('zl') ? 'zigbee' : 'network', 'edge', edge.id, () => showEdge(edge.id), () => focusEdges([graph.edges.find(item => item.id === edge.id) ?? edge])));
    const meta = (parent, text) => {
        if (text) {
            parent.append(element('span', 'details-meta', text));
        }
    };

    // The route back to the gateway, one hop per line, preferring cables over Wi-Fi.
    const upstream = nodeId => {
        const hops = [];
        const seen = new Set([nodeId]);
        let current = nodeId;
        while (rawById.get(current)?.kind !== 'gateway') {
            const into = raw.edges.filter(edge => edge.target === current && edge.source !== current);
            const edge = into.find(item => !item.wireless) ?? into[0];
            if (!edge || seen.has(edge.source)) {
                break;
            }
            hops.unshift(edge);
            seen.add(edge.source);
            current = edge.source;
        }
        return hops;
    };

    // Patch panel ports a cable passes through, found from what's plugged into each panel.
    const patchHops = edge => raw.racks.flatMap(rack => (rack.panels ?? []).filter(panel => panel.kind === 'patch').flatMap(panel => panel.patches.filter(patch => patch.node && [[edge.source, edge.sourcePort], [edge.target, edge.targetPort]].some(([node, port]) => patch.node === node && (!patch.port || !port || patch.port === port))).map(patch => `${rack.name} · ${panel.name} Port ${patch.number} ${patch.side === 'back' ? 'Rear' : 'Front'}`)));

    const showRack = rackId => {
        const rack = raw.racks.find(item => item.id === rackId);
        heading(rack.name, [['Rack'], rack.online ? ['Online', 'online'] : ['Offline', 'offline']]);
        rows(section(), [['Room', roomsById.get(rack.room)?.name ?? ''], ['Height', `${rack.heightU}U`], ['Rack Map', button('Open Rack Map', () => openRack(rackId))]]);
        const list = element('ul', 'details-list');
        raw.nodes.filter(node => node.rack === rackId).sort((a, b) => b.rackU - a.rackU).forEach(node => {
            const item = element('li');
            item.append(deviceButton(node.id));
            meta(item, node.rackU ? `U${node.rackU}` : 'Not Placed');
            list.append(item);
        });
        section('Devices').append(list);
    };

    // Zigbee view: the mesh from Home Assistant's ZHA, fetched the first time the tab is opened.
    let zigbee = null;
    const zigbeeById = new Map();
    const roleNames = { coordinator: 'Coordinator', router: 'Router', client: 'End Device' };
    const zigbeeButton = nodeId => button(zigbeeById.get(nodeId)?.label ?? 'Unknown', () => follow('zigbee', 'node', nodeId, () => showDevice(nodeId), () => focusNode(nodeId)));
    const lqiText = lqi => lqi === null || lqi === undefined ? '' : `${lqi} (${lqi >= 150 ? 'Good' : lqi >= 80 ? 'Fair' : 'Poor'})`;
    const showZigbee = nodeId => {
        const node = zigbeeById.get(nodeId);
        heading(node.label, [[roleNames[node.kind] ?? node.kind], node.online ? ['Online', 'online'] : ['Offline', 'offline']]);
        let room = roomsById.get(node.room)?.name ?? 'No Room';
        if (details.dataset.zigbeeRoomUrl) {
            room = element('select', 'details-select');
            room.append(new Option('No Room', ''));
            raw.floors.forEach(floor => {
                const group = element('optgroup');
                group.label = floor.name;
                floor.rooms.forEach(item => group.append(new Option(item.name, item.id.substring(1), false, item.id === node.room)));
                room.append(group);
            });
            room.addEventListener('change', async () => {
                await post(details.dataset.zigbeeRoomUrl, { id: nodeId.substring(1), roomId: room.value });
                location.reload();
            });
        }
        rows(section(), [['Manufacturer', node.manufacturer], ['Model', node.model], ['IEEE', node.mac ? copyable(node.mac) : ''], ['Power', node.power], ['LQI', lqiText(node.lqi)], ['RSSI', node.rssi ? `${node.rssi} dBm` : ''], ['Room', room], ['Last Seen', node.lastSeen]]);
        const hops = [];
        for (let current = nodeId, guard = 0; guard < 50; guard++) {
            const edge = zigbee.edges.find(item => item.target === current);
            if (!edge) {
                break;
            }
            hops.unshift(edge);
            current = edge.source;
        }
        if (hops.length) {
            const list = element('ol', 'details-list');
            hops.forEach(edge => {
                const item = element('li');
                item.append(zigbeeButton(edge.source), document.createTextNode(' → '), zigbeeButton(edge.target));
                meta(item, edge.lqi ? `LQI ${edge.lqi}` : edge.label);
                list.append(item);
            });
            section('Route to Coordinator').append(list);
        }
        const children = zigbee.edges.filter(edge => edge.source === nodeId);
        if (children.length) {
            const list = element('ul', 'details-list');
            children.forEach(edge => {
                const item = element('li');
                item.append(zigbeeButton(edge.target));
                meta(item, [roleNames[zigbeeById.get(edge.target)?.kind], edge.lqi ? `LQI ${edge.lqi}` : ''].filter(part => part).join(' · '));
                list.append(item);
            });
            section('Connected Devices').append(list);
        }
    };

    // Services view: what each host reports running, fetched the first time the tab is opened or a device's details need it.
    // The Cloudflare tunnels come with them, each route with the service it reaches.
    let services = null;
    let serviceLinks = [];
    let tunnels = [];
    const servicesById = new Map();
    const tunnelsById = new Map();
    const routesById = new Map();
    let servicesLoading = null;
    let schedulesLoading = null;
    const loadSchedules = () => schedulesLoading ??= (async () => {
        try {
            return await (await fetch(container.dataset.schedulesUrl)).json();
        } catch (error) {
            return [];
        }
    })();
    const loadServices = () => servicesLoading ??= (async () => {
        try {
            const data = await (await fetch(container.dataset.servicesUrl)).json();
            services = data.hosts;
            serviceLinks = data.links;
            tunnels = data.tunnels ?? [];
        } catch (error) {
            services = [];
            serviceLinks = [];
            tunnels = [];
        }
        services.forEach(host => host.services.forEach(service => servicesById.set(service.id, { ...service, host: host })));
        tunnels.forEach(tunnel => {
            tunnelsById.set(tunnel.id, tunnel);
            tunnel.routes.forEach(route => {
                routesById.set(route.id, { ...route, tunnel: tunnel });
                if (route.service) {
                    publicServices.add(route.service);
                }
            });
        });
    })();
    // Services with a public hostname, which get a globe on their chip.
    const publicServices = new Set();
    const serviceGroupId = (hostId, group) => `group:${hostId}:${group}`;
    const serviceCategoryNames = { Data: 'Documents/Data', ThirdParty: '3rd Party' };
    const serviceKindNames = { Systemd: 'Systemd', Docker: 'Docker', TrueNasApp: 'TrueNAS App', PythonScript: 'Python Script', ApiRoute: 'API Route', Cloud: 'Cloud', Device: 'Device', Other: 'Other' };
    const showService = nodeId => {
        const service = servicesById.get(nodeId);
        heading(service.label, [[serviceKindNames[service.kind] ?? service.kind], service.online ? ['Reported', 'online'] : ['Missing', 'offline']]);
        rows(section(), [['Unit', service.name !== service.label ? service.name : ''], ['Host', rawById.has(service.host.id) ? deviceButton(service.host.id) : service.host.label], ['Category', serviceCategoryNames[service.category] ?? service.category], [service.kind === 'Docker' ? 'Compose Project' : service.kind === 'Cloud' ? 'Provider' : 'Group', service.group], ['Owner', service.mine ? 'Mine' : 'Third Party'], ['Source', service.manual ? 'Added by Hand' : 'Reported by Host'], ['Last Reported', service.lastSeen]]);
        const list = (title, links, other) => {
            if (!links.length) {
                return;
            }
            const items = element('ul', 'details-list');
            links.forEach(link => {
                const item = element('li');
                item.append(serviceButton(other(link)));
                meta(item, link.notes);
                items.append(item);
            });
            section(title).append(items);
        };
        list('Uses', serviceLinks.filter(link => link.source === nodeId), link => link.target);
        list('Used By', serviceLinks.filter(link => link.target === nodeId), link => link.source);
        // The public hostnames reaching it through a tunnel, each walking to the hostname on the Cloudflare view.
        const domains = [...routesById.values()].filter(route => route.service === nodeId);
        if (domains.length) {
            const items = element('ul', 'details-list');
            domains.forEach(route => {
                const item = element('li');
                item.append(routeButton(route.id));
                meta(item, route.tunnel.name);
                items.append(item);
            });
            section('Domains').append(items);
        }
        // Where it's deployed from: its repo on GitHub, opening in a new tab, and the runner that deploys it.
        if (service.repository) {
            const repo = element('a', 'details-link', service.repository.replace(/^https?:\/\/github\.com\//, ''));
            repo.href = service.repository;
            repo.target = '_blank';
            repo.rel = 'noopener';
            rows(section('GitHub'), [['Repo', repo], ['Deployed By', servicesById.has(service.deployedBy) ? serviceButton(service.deployedBy, servicesById.get(service.deployedBy).label) : '']]);
        }
        // A runner lists the services it deploys.
        const deployed = [...servicesById.values()].filter(item => item.deployedBy === nodeId).toSorted((a, b) => a.label.localeCompare(b.label));
        if (deployed.length) {
            const items = element('ul', 'details-list');
            deployed.forEach(item => {
                const line = element('li');
                line.append(serviceButton(item.id, item.label));
                meta(line, item.repository.replace(/^https?:\/\/github\.com\//, ''));
                items.append(line);
            });
            section('Deploys').append(items);
        }
    };
    const serviceButton = (serviceId, text) => {
        const service = servicesById.get(serviceId);
        return button(text ?? (service ? `${service.label} (${service.host.label})` : 'Unknown'), () => follow('services', 'node', serviceId, () => showService(serviceId), () => focusNode(serviceId)));
    };
    const linkKindNames = { Other: 'Link', Database: 'Database', SignIn: 'Sign-in', Notification: 'Notification', Api: 'API', Monitoring: 'Monitoring', Media: 'Media', Device: 'Device', Email: 'Email' };
    const showServiceLink = linkId => {
        const link = serviceLinks.find(item => item.id === linkId);
        heading(`${servicesById.get(link.source)?.label ?? 'Unknown'} → ${servicesById.get(link.target)?.label ?? 'Unknown'}`, [[linkKindNames[link.kind] ?? link.kind]]);
        rows(section(), [['Service', serviceButton(link.source)], ['Uses', serviceButton(link.target)], ['Notes', link.notes]]);
    };

    // A tunnel and a public hostname, from the Cloudflare view.
    const domainLink = route => {
        const link = element('a', 'details-link', `${route.hostname}${route.path}`);
        link.href = `https://${route.hostname}${route.path}`;
        link.target = '_blank';
        link.rel = 'noopener';
        return link;
    };
    const routeButton = routeId => button(`${routesById.get(routeId)?.hostname ?? 'Unknown'}${routesById.get(routeId)?.path ?? ''}`, () => follow('cloudflare', 'node', routeId, () => showRoute(routeId), () => focusNode(routeId)));
    const tunnelButton = tunnelId => button(tunnelsById.get(tunnelId)?.name ?? 'Unknown', () => follow('cloudflare', 'node', tunnelId, () => showTunnel(tunnelId), () => focusNode(tunnelId)));
    const showTunnel = tunnelId => {
        const tunnel = tunnelsById.get(tunnelId);
        heading(tunnel.name, [['Tunnel'], tunnel.status === 'healthy' ? ['Healthy', 'online'] : [tunnel.status || 'Unknown', 'offline']]);
        rows(section(), [['Runs On', rawById.has(tunnel.host) ? deviceButton(tunnel.host) : 'Not known, pick it on the Domains page'], ['Version', tunnel.version], ['Routes Set In', tunnel.remoteConfig ? 'Cloudflare Dashboard' : 'cloudflared Config File']]);
        const items = element('ul', 'details-list');
        tunnel.routes.forEach(route => {
            const item = element('li');
            item.append(routeButton(route.id));
            meta(item, servicesById.get(route.service)?.label ?? 'No service found');
            items.append(item);
        });
        section('Hostnames').append(items);
    };
    const showRoute = routeId => {
        const route = routesById.get(routeId);
        heading(`${route.hostname}${route.path}`, [['Hostname']]);
        rows(section(), [['Opens', domainLink(route)], ['Goes To', route.target], ['Tunnel', tunnelButton(route.tunnel.id)], ['Service', servicesById.has(route.service) ? serviceButton(route.service) : 'Not found by port, pick it on the Domains page'], ['Matched', route.service ? route.manual ? 'Picked by Hand' : 'By Port' : '']]);
    };

    const showZone = zoneId => {
        const zone = zonesById.get(zoneId);
        heading(zone.name, [['Domain']]);
        // Its hostnames, under the tunnel each goes through.
        zone.tunnels.forEach(tunnel => {
            const part = section();
            rows(part, [['Tunnel', tunnelButton(tunnel.id)]]);
            const items = element('ul', 'details-list');
            tunnel.routes.filter(route => zoneOf(route.hostname) === zone.name).forEach(route => {
                const item = element('li');
                item.append(routeButton(route.id));
                meta(item, servicesById.get(route.service)?.label ?? 'No service found');
                items.append(item);
            });
            part.append(items);
        });
    };

    // The UniFi firewall's zones and the rules between them, fetched the first time the Firewall view or a device's Reachable From list needs them.
    let firewall = null;
    let firewallLoading = null;
    const firewallZonesById = new Map();
    const firewallRulesById = new Map();
    const loadFirewall = () => firewallLoading ??= (async () => {
        try {
            firewall = await (await fetch(container.dataset.firewallUrl)).json();
        } catch (error) {
            firewall = { zones: [], rules: [] };
        }
        firewall.zones.forEach(zone => firewallZonesById.set(zone.id, zone));
        firewall.rules.forEach(rule => firewallRulesById.set(rule.id, rule));
        return firewall;
    })();
    // A device's zone, from the network its IP is in. The Default network has no VLAN of its own, so it counts as VLAN 1.
    const firewallZoneOf = node => {
        const network = node?.ip ? raw.networks.find(item => item.subnet && inSubnet(node.ip, item.subnet)) : null;
        return network ? firewall.zones.find(zone => !zone.internet && zone.vlanIds.includes(network.vlanId ?? 1)) ?? null : null;
    };
    const firewallEndText = end => end.label || `Anything in ${firewallZonesById.get(end.zone)?.name ?? 'Unknown'}`;
    const firewallPortsText = rule => [rule.protocol, rule.ports].filter(part => part).join(' ');
    const firewallRuleMeta = rule => [rule.action === 'Allow' ? '' : rule.action, firewallPortsText(rule), rule.return ? 'With Replies' : '', rule.limited ? 'Limited' : ''].filter(part => part).join(' · ');
    const firewallRuleButton = (rule, text) => button(text ?? `${firewallEndText(rule.source)} → ${firewallEndText(rule.destination)}`, () => follow('firewall', 'edge', rule.id, () => showFirewallRule(rule.id), () => focusEdges([graph.edges.find(edge => edge.id === rule.id) ?? { id: rule.id, source: '', target: '' }])));
    const firewallZoneButton = zoneId => button(firewallZonesById.get(zoneId)?.name ?? 'Unknown', () => follow('firewall', 'node', zoneId, () => showFirewallZone(zoneId), () => focusNode(zoneId)));
    const showFirewallZone = zoneId => {
        const zone = firewallZonesById.get(zoneId);
        heading(zone.name, [[zone.internet ? 'Internet' : 'Firewall Zone']]);
        if (!zone.internet) {
            rows(section(), [['Networks', raw.networks.filter(network => zone.vlanIds.includes(network.vlanId ?? 1)).map(network => network.name).join(', ')], ['Within the Zone', zone.selfAllowed ? 'Allowed' : 'Blocked']]);
        }
        // The rules into and out of the zone, each opening the rule on the Firewall view.
        [['Rules In', rule => rule.destination.zone === zoneId], ['Rules Out', rule => rule.source.zone === zoneId]].forEach(([title, test]) => {
            const list = firewall.rules.filter(test);
            if (!list.length) {
                return;
            }
            const items = element('ul', 'details-list');
            list.forEach(rule => {
                const item = element('li');
                item.append(firewallRuleButton(rule));
                meta(item, firewallRuleMeta(rule));
                items.append(item);
            });
            section(title).append(items);
        });
    };
    // A shared line into one place, listing the rules that make it up.
    const showFirewallGroup = edges => {
        const first = edges[0].rule;
        heading(`${firewallEndText(first.destination)}${firewallPortsText(first) ? ` · ${firewallPortsText(first)}` : ''}`, [[first.action, first.action === 'Allow' ? 'online' : 'offline'], [`${edges.length} Rules`]]);
        const items = element('ul', 'details-list');
        edges.forEach(edge => {
            const item = element('li');
            item.append(firewallRuleButton(edge.rule, firewallEndText(edge.rule.source)));
            meta(item, edge.rule.name);
            items.append(item);
        });
        section('From').append(items);
    };
    const showFirewallRule = ruleId => {
        const rule = firewallRulesById.get(ruleId);
        heading(rule.name, [[rule.action, rule.action === 'Allow' ? 'online' : 'offline'], [rule.default ? 'Zone Default' : `${rule.origin} Policy`]]);
        const end = item => item.device && rawById.has(item.device) ? deviceButton(item.device) : firewallEndText(item);
        rows(section(), [
            ['From', end(rule.source)],
            ['From Zone', firewallZoneButton(rule.source.zone)],
            ['To', end(rule.destination)],
            ['To Zone', firewallZoneButton(rule.destination.zone)],
            ['Protocol', rule.protocol || 'Any'],
            ['Ports', rule.ports || 'Any'],
            ['Source Ports', rule.sourcePorts],
            ['Replies', rule.return ? 'Allowed' : 'Not Allowed'],
            ['Also Filtered By', rule.limited]
        ]);
    };

    const showDevice = nodeId => {
        if (firewallZonesById.has(nodeId)) {
            showFirewallZone(nodeId);
            return;
        }
        if (zonesById.has(nodeId)) {
            showZone(nodeId);
            return;
        }
        if (tunnelsById.has(nodeId)) {
            showTunnel(nodeId);
            return;
        }
        if (routesById.has(nodeId)) {
            showRoute(nodeId);
            return;
        }
        if (servicesById.has(nodeId)) {
            showService(nodeId);
            return;
        }
        if (zigbeeById.has(nodeId) && !rawById.has(nodeId)) {
            showZigbee(nodeId);
            return;
        }
        if (nodeId.startsWith('k')) {
            showRack(nodeId);
            return;
        }
        const node = rawById.get(nodeId);
        if (!node) {
            return;
        }
        heading(node.label, [[kindNames[node.kind] ?? node.kind], node.online ? ['Online', 'online'] : ['Offline', 'offline']]);

        // Where it is, with a picker to move it to another room. A device in a rack moves with its rack.
        const rack = raw.racks.find(item => item.id === node.rack);
        let room = roomsById.get(node.room)?.name ?? 'No Room';
        if (!rack && details.dataset.roomUrl) {
            room = element('select', 'details-select');
            room.append(new Option('No Room', ''));
            raw.floors.forEach(floor => {
                const group = element('optgroup');
                group.label = floor.name;
                floor.rooms.forEach(item => group.append(new Option(item.name, item.id.substring(1), false, item.id === node.room)));
                room.append(group);
            });
            room.addEventListener('change', async () => {
                await post(details.dataset.roomUrl, { id: nodeId.substring(1), roomId: room.value });
                location.reload();
            });
        }
        rows(section(), [
            ['Model', node.model],
            ['IP', node.ip ? copyable(node.ip) : ''],
            ['MAC', node.mac ? copyable(node.mac) : ''],
            ['Room', room],
            ['Rack', rack ? (() => {
                const wrap = element('span');
                wrap.append(button(rack.name, () => openRack(rack.id)));
                meta(wrap, node.rackU ? `U${node.rackU}` : 'Not Placed');
                return wrap;
            })() : ''],
            ['Last Seen', node.lastSeen]
        ]);

        // Wake, sleep and power off, for a device set up on the Power page. Wake needs it down, the others need it up.
        if (node.powerActions?.length && details.dataset.powerUrl) {
            const part = section('Power');
            const actions = element('div', 'details-power');
            const message = element('p', 'details-power-message');
            message.hidden = true;
            const powerButton = (action, handler, text, className, question, enabled) => {
                if (!node.powerActions.includes(action)) {
                    return;
                }
                const item = button(text, async () => {
                    if (question && !confirm(question)) {
                        return;
                    }
                    item.disabled = true;
                    try {
                        const response = await fetch(`${details.dataset.powerUrl}?${new URLSearchParams({ handler, id: nodeId.substring(1) })}`, { method: 'POST', headers: { RequestVerificationToken: token, 'X-Requested-With': 'fetch' } });
                        message.textContent = (await response.json()).message;
                    } catch (error) {
                        console.error(error);
                        message.textContent = 'The request failed.';
                    }
                    message.hidden = false;
                }, `button ${className}`);
                item.disabled = !enabled;
                actions.append(item);
            };
            powerButton('wake', 'Wake', 'Wake', '', null, !node.online);
            powerButton('sleep', 'Sleep', 'Sleep', 'button-secondary', `Put ${node.label} to sleep?`, node.online);
            powerButton('poweroff', 'PowerOff', 'Power Off', 'button-danger', `Power off ${node.label}?`, node.online);
            part.append(actions, message);
        }

        const wifi = raw.edges.find(edge => edge.wireless && edge.target === nodeId);
        if (wifi) {
            rows(section('Wi-Fi'), [['Access Point', deviceButton(wifi.source)], ['SSID', wifi.ssid], ['Band', wifi.band], ['Channel', wifi.channel ?? ''], ['Signal', wifi.signal ? `${wifi.signal} dBm` : ''], ['Rate', wifi.rate ? `${wifi.rate} Mbps` : '']]);
        }

        const hops = upstream(nodeId);
        if (hops.length) {
            const list = element('ol', 'details-list');
            hops.forEach(edge => {
                const item = element('li');
                item.append(edgeButton(edge, `${endText(edge.source, edge.sourcePort)} → ${endText(edge.target, edge.targetPort)}`));
                meta(item, edge.wireless ? 'Wi-Fi' : speedText(portsById.get(edge.sourcePort)));
                list.append(item);
            });
            section('Upstream').append(list);
        }

        const connections = raw.edges.filter(edge => edge.source === nodeId || edge.target === nodeId);
        if (connections.length) {
            const list = element('ul', 'details-list');
            connections.forEach(edge => {
                const outgoing = edge.source === nodeId;
                const mine = portsById.get(outgoing ? edge.sourcePort : edge.targetPort);
                const item = element('li');
                item.append(edgeButton(edge, `${mine ? `Port ${mine.index} ` : ''}${outgoing ? '→' : '←'} ${endText(outgoing ? edge.target : edge.source, outgoing ? edge.targetPort : edge.sourcePort)}`));
                const port = portsById.get(edge.sourcePort);
                meta(item, edge.wireless ? `Wi-Fi${edge.band ? ` · ${edge.band}` : ''}` : [speedText(port), port?.poEPower ? `${port.poEPower.toFixed(1)} W` : '', edge.splitter ? 'Splitter' : '', edge.injector ? 'Injector' : ''].filter(part => part).join(' · '));
                list.append(item);
            });
            section('Connections').append(list);
        }

        // What runs on it, a link to each on the Services view.
        const running = section('Services');
        loadServices().then(() => {
            const list = (services.find(host => host.id === nodeId)?.services ?? []).toSorted((a, b) => a.label.localeCompare(b.label));
            if (!list.length) {
                running.remove();
                return;
            }
            // Services in the same Compose project share a line, like paperless-ngx: gotenberg, paperless, postgres, so a busy host stays short.
            const lines = new Map();
            list.forEach(service => {
                const key = service.group ? `group:${service.group}` : `service:${service.id}`;
                lines.set(key, [...(lines.get(key) ?? []), service]);
            });
            const items = element('ul', 'details-list');
            [...lines.values()].toSorted((a, b) => (a[0].group || a[0].label).localeCompare(b[0].group || b[0].label)).forEach(group => {
                const item = element('li');
                const first = group[0];
                if (first.group && !(group.length === 1 && first.label === first.group)) {
                    item.append(element('span', 'details-group', `${first.group}: `));
                }
                group.forEach((service, index) => {
                    if (index > 0) {
                        item.append(', ');
                    }
                    item.append(serviceButton(service.id, service.label));
                });
                meta(item, serviceKindNames[first.kind] ?? first.kind);
                items.append(item);
            });
            running.append(items);
        });

        // What it runs on a schedule, each opening the Schedule page on this host.
        const scheduled = section('Scheduled');
        loadSchedules().then(tasks => {
            const list = tasks.filter(task => task.device === nodeId);
            if (!list.length) {
                scheduled.remove();
                return;
            }
            const items = element('ul', 'details-list');
            list.forEach(task => {
                const item = element('li');
                const link = element('a', 'details-link', task.name);
                link.href = `${container.dataset.scheduleUrl}?host=${encodeURIComponent(task.host)}`;
                item.append(link);
                meta(item, [task.when, task.source, task.active ? '' : 'Off'].filter(part => part).join(' · '));
                items.append(item);
            });
            scheduled.append(items);
        });

        // What can reach it through the UniFi firewall: its own zone when that's allowed, and the rules into its zone that cover it, whole-zone or naming it.
        const reachable = section('Reachable From');
        // Its own side: the ports it listens on beyond itself, whether ufw lets the network in to each, and its ufw rules, with any nothing listens on marked.
        const open = section('Open Ports');
        const ufw = section('ufw Rules');
        loadFirewall().then(() => {
            const host = firewall.hosts?.find(item => item.device === nodeId);
            if (!host?.ports.length) {
                open.remove();
            } else {
                if (host.ufw) {
                    meta(open.querySelector('h3'), `ufw ${host.ufw}${host.defaultIncoming ? ` · Default ${host.defaultIncoming[0].toUpperCase()}${host.defaultIncoming.slice(1)}` : ''}`);
                }
                const table = element('table', 'details-table');
                const head = element('tr');
                ['Port', 'Process', 'Reachable From'].forEach(text => head.append(element('th', null, text)));
                table.append(head);
                host.ports.forEach(port => {
                    const line = element('tr', port.open ? '' : 'down');
                    line.append(element('td', null, `${port.port}/${port.protocol}`), element('td', null, port.process || 'Kernel'), element('td', null, [port.reach, port.address ? `Only on ${port.address}` : ''].filter(part => part).join(' · ')));
                    table.append(line);
                });
                open.append(table);
            }
            if (!host?.ufwRules.length) {
                ufw.remove();
            } else {
                const items = element('ul', 'details-list');
                host.ufwRules.forEach(rule => {
                    const item = element('li', rule.used ? '' : 'details-unused', `${rule.to} ← ${rule.from}`);
                    meta(item, [rule.action === 'ALLOW IN' ? '' : rule.action, rule.used ? '' : 'Nothing Listening'].filter(part => part).join(' · '));
                    items.append(item);
                });
                ufw.append(items);
            }
        });
        loadFirewall().then(() => {
            const zone = firewallZoneOf(node);
            if (!zone) {
                reachable.remove();
                return;
            }
            const items = element('ul', 'details-list');
            if (zone.selfAllowed) {
                const item = element('li');
                item.append(button(`Anything in ${zone.name}`, () => follow('firewall', 'node', zone.id, () => showFirewallZone(zone.id), () => focusNode(zone.id))));
                meta(item, 'Zone Default');
                items.append(item);
            }
            firewall.rules.filter(rule => rule.action === 'Allow' && rule.destination.zone === zone.id && (rule.destination.device ? rule.destination.device === nodeId : !rule.destination.label)).forEach(rule => {
                const item = element('li');
                item.append(firewallRuleButton(rule, firewallEndText(rule.source)));
                meta(item, [firewallPortsText(rule) || 'Any Port', rule.limited ? 'Limited' : ''].filter(part => part).join(' · '));
                items.append(item);
            });
            if (!items.children.length) {
                items.append(element('li', null, `Nothing outside ${zone.name}`));
            }
            reachable.append(items);
        });

        if (node.ports.length) {
            const table = element('table', 'details-table');
            const head = element('tr');
            ['Port', 'Speed', 'PoE', 'VLANs', 'Connected To'].forEach(text => head.append(element('th', null, text)));
            table.append(head);
            node.ports.forEach(port => {
                const line = element('tr', port.up ? '' : 'down');
                line.append(element('td', null, port.index), element('td', null, speedText(port)), element('td', null, port.poEPower ? `${port.poEPower.toFixed(1)} W` : ''), element('td', null, `${port.network ?? ''}${port.tagged?.length ? ` +${port.tagged.length}` : ''}`));
                const connected = element('td');
                raw.edges.filter(edge => edge.sourcePort === port.id || edge.targetPort === port.id).forEach(edge => connected.append(deviceButton(edge.sourcePort === port.id ? edge.target : edge.source)));
                line.append(connected);
                line.querySelector('td:nth-child(4)').title = vlanText(port);
                table.append(line);
            });
            section('Ports').append(table);
        }
    };

    const showEdge = edgeId => {
        if (edgeId.startsWith('zl') && zigbee) {
            const link = zigbee.edges.find(item => item.id === edgeId);
            heading(`${zigbeeById.get(link.source)?.label} → ${zigbeeById.get(link.target)?.label}`, [[link.zigbee ? 'Zigbee' : 'USB'], link.online ? ['Online', 'online'] : ['Offline', 'offline']]);
            rows(section(), [['From', zigbeeButton(link.source)], ['To', zigbeeButton(link.target)], ['LQI', lqiText(link.lqi)], ['Notes', link.detail]]);
            return;
        }
        const edge = rawEdgesById.get(edgeId);
        if (!edge) {
            return;
        }
        if (edge.wireless) {
            heading(`${rawById.get(edge.source)?.label} → ${rawById.get(edge.target)?.label}`, [['Wi-Fi'], edge.online ? ['Online', 'online'] : ['Offline', 'offline']]);
            rows(section(), [['Access Point', deviceButton(edge.source)], ['Device', deviceButton(edge.target)], ['SSID', edge.ssid], ['Band', edge.band], ['Channel', edge.channel ?? ''], ['Signal', edge.signal ? `${edge.signal} dBm` : ''], ['Rate', edge.rate ? `${edge.rate} Mbps` : '']]);
            return;
        }
        const from = portsById.get(edge.sourcePort);
        heading(`${endText(edge.source, edge.sourcePort)} → ${endText(edge.target, edge.targetPort)}`, [[edge.manual ? 'Manual' : 'UniFi'], edge.online ? ['Online', 'online'] : ['Offline', 'offline']]);
        const end = (nodeId, portId) => {
            const wrap = element('span');
            wrap.append(deviceButton(nodeId));
            const port = portsById.get(portId);
            meta(wrap, port ? `Port ${port.index}${port.name ? ` · ${port.name}` : ''}` : '');
            return wrap;
        };
        // Yes or No for a splitter or injector, with a button to add or remove it on a real link.
        const inline = (on, url) => {
            if (!edge.id.startsWith('l') || !url) {
                return on ? 'Yes' : 'No';
            }
            const wrap = element('span');
            wrap.append(on ? 'Yes ' : 'No ');
            wrap.append(button(on ? 'Remove' : 'Add', async () => {
                await post(url, { id: edge.id.substring(1) });
                location.reload();
            }, 'details-mini'));
            return wrap;
        };
        const hops = patchHops(edge);
        rows(section(), [
            ['From', end(edge.source, edge.sourcePort)],
            ['To', end(edge.target, edge.targetPort)],
            ['Speed', speedText(from)],
            ['PoE', poeText(from) || 'No'],
            ['PoE Splitter', inline(edge.splitter, details.dataset.splitterUrl)],
            ['PoE Injector', inline(edge.injector, details.dataset.injectorUrl)],
            ['VLANs', vlanText(from)],
            ['Patch Panel', hops.length ? hops.join('\n') : ''],
            ['Notes', edge.notes]
        ]);
    };

    const showPort = (nodeId, portId) => {
        const port = portsById.get(portId);
        const node = rawById.get(nodeId);
        heading(`${node?.label} Port ${port.index}`, [[port.up ? speedText(port) : 'Down', port.up ? 'online' : 'offline']]);
        const connected = element('span');
        raw.edges.filter(edge => edge.sourcePort === portId || edge.targetPort === portId).forEach(edge => connected.append(edgeButton(edge, endText(edge.sourcePort === portId ? edge.target : edge.source, edge.sourcePort === portId ? edge.targetPort : edge.sourcePort))));
        rows(section(), [['Device', deviceButton(nodeId)], ['Name', port.name], ['Speed', speedText(port)], ['PoE', poeText(port)], ['Untagged VLAN', port.network], ['Tagged VLANs', (port.tagged ?? []).join(', ')], ['Connected To', connected.childNodes.length ? connected : '']]);
    };

    // A group of cables or Wi-Fi links, like an arc between rooms.
    const showEdges = (title, edges) => {
        heading(title, [[`${edges.length} ${edges.length === 1 ? 'Link' : 'Links'}`]]);
        const list = element('ul', 'details-list');
        edges.forEach(edge => {
            const item = element('li');
            item.append(edgeButton(edge, edge.zigbee ? `${zigbeeById.get(edge.source)?.label} → ${zigbeeById.get(edge.target)?.label}` : `${endText(edge.source, edge.sourcePort)} → ${endText(edge.target, edge.targetPort)}`));
            meta(item, edge.zigbee ? edge.lqi ? `LQI ${edge.lqi}` : 'Zigbee' : edge.wireless ? 'Wi-Fi' : speedText(portsById.get(edge.sourcePort)));
            list.append(item);
        });
        section().append(list);
    };

    const drawEdge = (edge, points, parent) => {
        const clean = tidy(points);
        if (clean.length < 2) {
            return;
        }
        const d = roundedPath(clean);
        const group = create('g', { class: 'map-edge' + (edge.online ? '' : ' offline') + (edge.tagged ? ' tagged' : '') + (edge.zigbee ? ' zigbee' : ''), 'data-edge': edge.id }, parent);
        create('path', { d: d, class: 'map-edge-hit' }, group);
        drawLine(edge, clean, 'map-edge-line', group, true);
        group.addEventListener('click', event => {
            event.stopPropagation();
            showEdge(edge.id);
            focusEdges([edge]);
        });
    };

    // A gentle wave along each straight run, used for Wi-Fi connections.
    const wavePath = points => patternedPath(points, (from, to, calmFrom, calmTo) => {
        const amplitude = 2.5;
        const run = gridRun(from, to, 5, calmFrom, calmTo);
        if (!run || run.marks.length < 3) {
            return '';
        }
        const start = run.at(run.marks[0], 0);
        return ` L ${start.x} ${start.y}` + run.marks.slice(1).map((mark, index) => {
            const before = run.marks[index];
            const control = run.at((before + mark) / 2, even(Math.min(before, mark)) ? amplitude * 2 : -amplitude * 2);
            const end = run.at(mark, 0);
            return ` Q ${control.x} ${control.y} ${end.x} ${end.y}`;
        }).join('');
    });

    // A PoE splitter or injector sits inline near the end of a cable. A splitter takes the power off, so the cable carries PoE up to it and plain Ethernet after it; an injector puts it on, so it's the other way round.
    const splitAt = (points, distance) => {
        let remaining = distance;
        for (let i = points.length - 1; i > 0; i--) {
            const from = points[i - 1];
            const to = points[i];
            const length = Math.hypot(to.x - from.x, to.y - from.y);
            if (length >= remaining && length > 0) {
                const at = { x: to.x + (from.x - to.x) * remaining / length, y: to.y + (from.y - to.y) * remaining / length };
                return { before: [...points.slice(0, i), at], after: [at, ...points.slice(i)], at: at, vertical: from.x === to.x };
            }
            remaining -= length;
        }
        return null;
    };
    const pathLength = points => points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);
    const drawSplitter = (at, vertical, colour, parent, title) => {
        const group = create('g', { class: 'poe-splitter', transform: `translate(${at.x}, ${at.y})` }, parent);
        create('rect', { x: vertical ? -7 : -9, y: vertical ? -9 : -7, width: vertical ? 14 : 18, height: vertical ? 18 : 14, rx: 4, fill: colour }, group);
        create('polygon', { points: '1.5,-6 -3.5,1 -0.5,1 -1.5,6 3.5,-1 0.5,-1' }, group);
        create('title', {}, group).textContent = title;
    };
    // Draws a cable's line, split at its PoE splitter or injector when it has one: full colour with the zigzag on the powered side, the plain darker shade on the other.
    const drawLine = (edge, clean, lineClass, parent, splitterAtEnd) => {
        const split = (edge.splitter || edge.injector) && splitterAtEnd !== null ? splitAt(splitterAtEnd ? clean : [...clean].reverse(), Math.min(40, pathLength(clean) * 0.3)) : null;
        if (edge.wireless) {
            traced(create('path', { d: wavePath(clean), class: `${lineClass} wireless`, stroke: colours.wifi }, parent), clean);
            return;
        }
        if (edge.zigbee) {
            traced(create('path', { d: roundedPath(clean), class: lineClass, stroke: colours.zigbee }, parent), clean);
            return;
        }
        if (!split) {
            traced(create('path', { d: edge.poE && !edge.back ? zigzagPath(clean) : roundedPath(clean), class: lineClass, stroke: cableColour(edge) }, parent), clean);
            return;
        }
        // A splitter has the power before it and plain Ethernet after; an injector is the other way round.
        const powered = { d: points => edge.back ? roundedPath(points) : zigzagPath(points), stroke: colours[edge.style] ?? '#7b8794' };
        const plain = { d: roundedPath, stroke: cableColour({ ...edge, poE: false }) };
        const [before, after] = edge.injector ? [plain, powered] : [powered, plain];
        traced(create('path', { d: before.d(split.before), class: lineClass, stroke: before.stroke }, parent), split.before);
        traced(create('path', { d: after.d(split.after), class: lineClass, stroke: after.stroke }, parent), split.after);
        drawSplitter(split.at, split.vertical, colours[edge.style] ?? '#7b8794', parent, edge.injector ? 'PoE Injector' : 'PoE Splitter');
    };

    // A device with its ports, or just its name when compact.
    const drawNode = (node, x, y, width, height, parent, compact, scale) => {
        const group = create('g', { class: `map-node ${node.kind}${zigbeeById.has(node.id) && !rawById.has(node.id) ? ' zigbee' : ''}${node.hue ? ' hue' : ''}${node.online ? '' : ' offline'}`, transform: `translate(${x}, ${y}) scale(${scale ?? 1})`, 'data-node': node.id }, parent);
        create('rect', { width: width, height: height, rx: compact ? 4 : 8, class: 'map-node-box' }, group);
        const label = create('text', { x: width / 2, y: !compact && node.ports.length ? 18 : height / 2 + 4, class: 'map-node-label' }, group);
        label.textContent = node.label;
        // A service with a public hostname has a small globe at the right of its chip, with its name centred in the rest.
        if (compact && publicServices.has(node.id)) {
            label.setAttribute('x', (width - globeSpace) / 2);
            const globe = create('g', { class: 'map-globe', transform: `translate(${width - 12}, ${height / 2})` }, group);
            create('circle', { r: 5 }, globe);
            create('ellipse', { rx: 2, ry: 5 }, globe);
            create('line', { x1: -5, y1: 0, x2: 5, y2: 0 }, globe);
        }
        group.addEventListener('click', event => {
            event.stopPropagation();
            showDevice(node.id);
            focusNode(node.id);
            if (node.kind === 'rack') {
                openRack(node.id);
            }
        });
        if (compact) {
            return;
        }
        node.ports.forEach((port, index) => {
            const square = create('g', { class: 'map-port', transform: `translate(${portX(index)}, ${portY(port, height)})` }, group);
            create('rect', { width: portSize, height: portSize, rx: 2, fill: colours[port.style] ?? '#7b8794' }, square);
            const number = create('text', { x: portSize / 2, y: portSize / 2 + 3, class: 'map-port-label' + (darkText.includes(port.style) ? ' dark' : '') }, square);
            number.textContent = port.index;
            create('title', {}, square).textContent = port.detail;
            square.addEventListener('click', event => {
                event.stopPropagation();
                showPort(node.id, port.id);
            });
        });
    };

    // Room and floor names go on a layer above the cables, on a plate in the background colour so a cable passing behind never hides them.
    let labelLayer = null;
    const drawTitle = (text, x, y, size, plateClass, textClass, parent) => {
        if (!text) {
            return;
        }
        measure.font = `${size === 14 ? 700 : 600} ${size}px ${fontFamily}`;
        const width = measure.measureText(text).width;
        create('rect', { x: x - 4, y: y - size, width: width + 8, height: size + 6, rx: 3, class: plateClass }, labelLayer ?? parent);
        create('text', { x: x, y: y, class: textClass }, labelLayer ?? parent).textContent = text;
    };
    const drawRoom = (name, x, y, width, height, parent) => {
        create('rect', { x: x, y: y, width: width, height: height, rx: 6, class: 'map-room-box' }, parent);
        drawTitle(name, x + 8, y + 17, 12, 'map-room-plate', 'map-room-title', parent);
    };

    const drawFrame = (title, x, y, width, height, parent) => {
        create('rect', { x: x, y: y, width: width, height: height, rx: 8, class: 'map-floor-box' }, parent);
        drawTitle(title, x + groupPadding, y + 20, 14, 'map-floor-plate', 'map-floor-title', parent);
    };

    // A device drawn as just its name, used on the Floor Plan view.
    const chipSize = node => {
        if (node.kind === 'rack') {
            const side = roundUp(Math.max(textWidth(node.label, true) + 16, 64), 8);
            return { width: side, height: side };
        }
        return { width: roundUp(textWidth(node.label, isInfrastructure(node)) + 16 + (publicServices.has(node.id) ? globeSpace : 0), 8), height: chipHeight };
    };

    // Lays out a set of devices with ELK and routes their lines. Client devices at the end of a chain are stacked in a column under their parent instead of spreading sideways.
    // Compact lays devices out as name-only chips; aspect asks ELK to pack separate groups to roughly that width-to-height ratio.
    // On chips the exit point along the edge doesn't matter, so where ELK routed a cable with a sideways jog, slide its exit along the chip so it drops straight down instead.
    // All of a chip's exits move together, keeping at least 8px between them; a jog stays where the straight line would run through another box.
    const straighten = (layout, group, layoutById, stackItemsByEdge) => {
        const edgesById = new Map(group.edges.map(edge => [edge.id, edge]));
        const same = (a, b) => Math.abs(a - b) < 0.5;
        const exits = new Map();
        (layout.edges ?? []).forEach(layoutEdge => {
            const edge = edgesById.get(layoutEdge.id);
            const sections = layoutEdge.sections ?? [];
            if (!edge || sections.length !== 1) {
                return;
            }
            const section = sections[0];
            const bends = section.bendPoints ?? [];
            const source = layoutById.get(edge.source);
            const stackId = stackItemsByEdge.get(edge.id)?.stack.id;
            let wanted = null;
            if (bends.length === 2 && same(section.startPoint.x, bends[0].x) && same(bends[0].y, bends[1].y) && same(bends[1].x, section.endPoint.x) && source) {
                const x = section.endPoint.x;
                const clear = !layout.children.some(child => child.id !== edge.source && child.id !== edge.target && child.id !== stackId && x > child.x - 4 && x < child.x + child.width + 4 && child.y < section.endPoint.y && child.y + child.height > section.startPoint.y);
                wanted = x >= source.x + 4 && x <= source.x + source.width - 4 && clear ? x : null;
            }
            exits.set(edge.source, [...(exits.get(edge.source) ?? []), { section: section, wanted: wanted }]);
        });
        exits.forEach(list => {
            // Try moving every cable that wants to; drop the ones that would crowd a neighbour until the rest fit.
            let moving = list.filter(item => item.wanted !== null);
            const spaced = () => {
                const xs = list.map(item => moving.includes(item) ? item.wanted : item.section.startPoint.x).sort((a, b) => a - b);
                return xs.every((x, index) => index === 0 || x - xs[index - 1] >= 8);
            };
            while (moving.length && !spaced()) {
                const worst = moving.reduce((best, item) => Math.abs(item.wanted - item.section.startPoint.x) > Math.abs(best.wanted - best.section.startPoint.x) ? item : best);
                moving = moving.filter(item => item !== worst);
            }
            moving.forEach(item => {
                item.section.startPoint.x = item.wanted;
                item.section.bendPoints = [];
            });
        });
    };

    const layoutGroup = async (group, compact, aspect) => {
        const sizeFor = node => compact ? chipSize(node) : sizeOf(node);
        const stackEdgesByParent = new Map();
        group.edges.filter(edge => edge.source !== edge.target && !sources.has(edge.target) && nodesById.get(edge.target).kind === 'client' && incoming.get(edge.target).length === 1).forEach(edge => stackEdgesByParent.set(edge.source, [...(stackEdgesByParent.get(edge.source) ?? []), edge]));

        // A stack's lanes run down one side and each cable turns into its device from that side. Lanes on the left put the devices on the right, and the other way round.
        const makeStacks = leftSide => [...stackEdgesByParent.entries()].filter(([, edges]) => edges.length > 1).map(([parentId, edges]) => {
            edges.sort((a, b) => ((portsById.get(a.sourcePort)?.index ?? 0) - (portsById.get(b.sourcePort)?.index ?? 0)) || nodesById.get(a.target).label.localeCompare(nodesById.get(b.target).label));
            const id = `stack-${parentId}`;
            const left = leftSide.has(id);
            const leafWidth = Math.max(...edges.map(edge => sizeFor(nodesById.get(edge.target)).width));
            const lanesWidth = edges.length * laneGap + 16;
            let y = 0;
            const items = edges.map((edge, lane) => {
                const size = sizeFor(nodesById.get(edge.target));
                const item = { edge: edge, node: nodesById.get(edge.target), lane: lane, x: left ? lanesWidth : leafWidth - size.width, y: y, width: size.width, height: size.height };
                y += size.height + stackGap;
                return item;
            });
            // The top device takes the lane nearest the devices so no two cables cross.
            const laneX = lane => left ? (edges.length - 1 - lane) * laneGap + 4 : leafWidth + 16 + lane * laneGap;
            return { id: id, parentId: parentId, left: left, items: items, laneX: laneX, entryX: left ? lanesWidth : leafWidth, width: leafWidth + lanesWidth, height: y - stackGap };
        });

        // On the Floor Plan, devices with no cables in the room are stacked in one column, the same distance apart as a stack under a switch.
        const connectedIds = new Set(group.edges.flatMap(edge => [edge.source, edge.target]));
        // A rack goes at the top of the column, above the other devices.
        const looseNodes = compact ? group.nodes.filter(node => !connectedIds.has(node.id)).sort((a, b) => (b.kind === 'rack') - (a.kind === 'rack')) : [];
        let looseY = 0;
        const loose = looseNodes.length > 1 ? {
            id: 'loose',
            items: looseNodes.map(node => {
                const size = sizeFor(node);
                const item = { node: node, x: 0, y: looseY, width: size.width, height: size.height };
                looseY += size.height + stackGap;
                return item;
            }),
            width: Math.max(...looseNodes.map(node => sizeFor(node).width))
        } : null;

        const run = async leftSide => {
            const stacks = makeStacks(leftSide);
            const stackItemsByEdge = new Map(stacks.flatMap(stack => stack.items.map(item => [item.edge.id, { stack: stack, item: item }])));
            const stackedNodeIds = new Set([...stacks.flatMap(stack => stack.items.map(item => item.node.id)), ...(loose ? looseNodes.map(node => node.id) : [])]);
            // Chips have no ports, so each cable gets its own spot along the bottom and ELK spreads them out rather than running them on top of each other.
            const outgoing = new Map();
            group.edges.forEach(edge => outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), edge]));
            const elkGraph = {
                id: 'root',
                layoutOptions: {
                    'elk.algorithm': 'layered',
                    'elk.direction': 'DOWN',
                    'elk.edgeRouting': 'ORTHOGONAL',
                    'elk.layered.spacing.nodeNodeBetweenLayers': '50',
                    'elk.layered.spacing.edgeNodeBetweenLayers': '20',
                    'elk.layered.spacing.edgeEdgeBetweenLayers': '10',
                    'elk.spacing.nodeNode': '24',
                    'elk.spacing.edgeEdge': '10',
                    'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
                    'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
                    ...(aspect ? { 'elk.aspectRatio': String(aspect) } : {})
                },
                children: [
                    ...group.nodes.filter(node => !stackedNodeIds.has(node.id)).map(node => {
                        const size = sizeFor(node);
                        if (compact) {
                            return {
                                id: node.id,
                                width: size.width,
                                height: size.height,
                                layoutOptions: { 'elk.portConstraints': 'FIXED_SIDE', 'elk.spacing.portPort': '8' },
                                ports: [{ id: `${node.id}-in`, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'NORTH' } }, ...(outgoing.get(node.id) ?? []).map(edge => ({ id: `${edge.id}-from`, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'SOUTH' } }))]
                            };
                        }
                        return {
                            id: node.id,
                            width: size.width,
                            height: size.height,
                            layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
                            ports: [
                                { id: `${node.id}-in`, x: size.width / 2, y: 0, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'NORTH' } },
                                { id: `${node.id}-out`, x: size.width / 2, y: size.height, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'SOUTH' } },
                                ...node.ports.map((port, index) => ({ id: port.id, x: portX(index), y: portY(port, size.height), width: portSize, height: portSize, layoutOptions: { 'elk.port.side': uplinkPortIds.has(port.id) ? 'NORTH' : 'SOUTH' } }))
                            ]
                        };
                    }),
                    ...(loose ? [{ id: loose.id, width: loose.width, height: looseY - stackGap }] : []),
                    ...stacks.map(stack => ({
                        id: stack.id,
                        width: stack.width,
                        height: stack.height,
                        layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
                        ports: stack.items.map(item => ({ id: `${stack.id}-lane-${item.lane}`, x: stack.laneX(item.lane), y: 0, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'NORTH' } }))
                    }))
                ],
                edges: group.edges.map(edge => {
                    const stacked = stackItemsByEdge.get(edge.id);
                    const target = stacked ? `${stacked.stack.id}-lane-${stacked.item.lane}` : compact ? `${edge.target}-in` : edge.targetPort || `${edge.target}-in`;
                    return { id: edge.id, sources: [compact ? `${edge.id}-from` : edge.sourcePort || `${edge.source}-out`], targets: [target] };
                })
            };
            const layout = await new ELK().layout(elkGraph);
            return { layout: layout, stacks: stacks, stackItemsByEdge: stackItemsByEdge };
        };

        // On the Floor Plan, lay out once, then put each stack's lanes on whichever side faces the device feeding it and lay out again.
        let pass = await run(new Set());
        if (compact && pass.stacks.length) {
            const byId = new Map(pass.layout.children.map(child => [child.id, child]));
            const leftSide = new Set(pass.stacks.filter(stack => byId.has(stack.parentId) && byId.get(stack.id).x + byId.get(stack.id).width / 2 > byId.get(stack.parentId).x + byId.get(stack.parentId).width / 2).map(stack => stack.id));
            if (leftSide.size) {
                pass = await run(leftSide);
            }
        }
        const { layout, stacks, stackItemsByEdge } = pass;
        const layoutById = new Map(layout.children.map(child => [child.id, child]));
        if (compact) {
            straighten(layout, group, layoutById, stackItemsByEdge);
        }
        const placements = [];
        layout.children.forEach(child => {
            const stack = stacks.find(candidate => candidate.id === child.id) ?? (loose && child.id === loose.id ? loose : null);
            if (stack) {
                stack.items.forEach(item => placements.push({ node: item.node, x: child.x + item.x, y: child.y + item.y, width: item.width, height: item.height, stacked: true }));
            } else {
                placements.push({ node: nodesById.get(child.id), x: child.x, y: child.y, width: child.width, height: child.height, stacked: false });
            }
        });
        return { layout: layout, layoutById: layoutById, layoutEdges: layout.edges ?? [], placements: placements, stackItemsByEdge: stackItemsByEdge, width: layout.width, height: layout.height };
    };

    // Draws a laid-out group with the lines ELK routed, as name-only chips when compact.
    const drawGroup = (result, layers, compact) => {
        result.layoutEdges.forEach(layoutEdge => {
            const edge = graph.edges.find(candidate => candidate.id === layoutEdge.id);
            const stacked = result.stackItemsByEdge.get(edge.id);
            (layoutEdge.sections || []).forEach(section => {
                const points = [section.startPoint, ...(section.bendPoints || []), section.endPoint];
                if (stacked) {
                    // Continue down the lane, then turn into the side of the stacked device.
                    const stackLayout = result.layoutById.get(stacked.stack.id);
                    const centreY = stackLayout.y + stacked.item.y + stacked.item.height / 2;
                    points.push({ x: section.endPoint.x, y: centreY }, { x: stackLayout.x + stacked.stack.entryX, y: centreY });
                }
                drawEdge(edge, points, layers.edges);
            });
        });
        result.placements.forEach(placement => {
            drawNode(placement.node, placement.x, placement.y, placement.width, placement.height, layers.nodes, compact);
        });
    };

    // Highlights a device or link and everything connected to it, fading the rest. Pass nothing to clear.
    let currentSvg = null;
    const focusOn = (nodeIds, edgeIds) => {
        if (!currentSvg) {
            return;
        }
        currentSvg.classList.toggle('focusing', nodeIds.size > 0 || edgeIds.size > 0);
        currentSvg.querySelectorAll('[data-node]').forEach(element => element.classList.toggle('related', nodeIds.has(element.dataset.node)));
        currentSvg.querySelectorAll('[data-edge]').forEach(element => element.classList.toggle('related', edgeIds.has(element.dataset.edge)));
        currentSvg.querySelectorAll('[data-edges]').forEach(element => element.classList.toggle('related', element.dataset.edges.split(' ').some(edgeId => edgeIds.has(edgeId))));
        // The faded lines are solid, so the picked ones are moved on top of them, or a faded line on the same track would cover them.
        currentSvg.querySelectorAll('[data-edge].related, [data-edges].related').forEach(element => element.parentNode.appendChild(element));
    };
    // A device's links include its Zigbee arcs to other rooms, and a service's its dependencies on the All view, which only show while it's selected.
    const focusNode = nodeId => {
        const edges = [...graph.edges, ...(graph.zigbeeArcs ?? []), ...(graph.dependencies ?? []), ...(graph.tunnelLinks ?? [])].filter(edge => edge.source === nodeId || edge.target === nodeId);
        focusOn(new Set([nodeId, ...edges.flatMap(edge => [edge.source, edge.target])]), new Set(edges.map(edge => edge.id)));
    };
    const focusEdges = edges => focusOn(new Set(edges.flatMap(edge => [edge.source, edge.target])), new Set(edges.map(edge => edge.id)));
    const clearFocus = () => focusOn(new Set(), new Set());

    // All view: each floor is laid out by ELK on its own with its rooms and devices, and the floors sit side by side like the Floor Plan. Not to scale.
    // A line between floors leaves through the top of its floor, at the spot ELK picks to cross as little as possible, and runs across above the floors.
    // The Zigbee view uses the same layout with just the floors, so the mesh stays one tree.
    const layoutNested = async withRooms => {
        const groupOptions = { 'elk.algorithm': 'layered', 'elk.direction': 'DOWN', 'elk.edgeRouting': 'ORTHOGONAL', 'elk.hierarchyHandling': 'INCLUDE_CHILDREN', 'elk.layered.mergeHierarchyEdges': 'false', 'elk.layered.spacing.nodeNodeBetweenLayers': '50', 'elk.layered.spacing.edgeNodeBetweenLayers': '20', 'elk.layered.spacing.edgeEdgeBetweenLayers': '10', 'elk.spacing.nodeNode': '30', 'elk.spacing.edgeEdge': '10', 'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF' };
        const groups = [
            ...graph.floors.map(floor => ({ id: `floor-${floor.id}`, rooms: floor.rooms, nodes: graph.nodes.filter(node => floor.rooms.some(item => item.id === node.room)) })),
            { id: 'floor-unplaced', rooms: [], nodes: graph.nodes.filter(node => !roomsById.has(node.room)) }
        ].filter(group => group.nodes.length);
        const groupOf = new Map(groups.flatMap(group => group.nodes.map(node => [node.id, group.id])));
        const crossing = new Set(graph.edges.filter(edge => groupOf.get(edge.source) !== groupOf.get(edge.target)).map(edge => edge.id));
        // On the All view a device without ports, like a server, has a box of its services under it. A rack's box has a titled section for each device in it.
        // Sections sit side by side, wrapping onto a new row past a set width.
        const serviceBoxes = new Map();
        if (withRooms && services) {
            const hostsById = new Map(services.map(host => [host.id, host]));
            graph.nodes.filter(node => !node.ports.length).forEach(node => {
                const hosts = (node.kind === 'rack' ? raw.nodes.filter(item => item.rack === node.id).map(item => hostsById.get(item.id)) : [hostsById.get(node.id)]).filter(host => host?.services.length).map(shownServices).sort((a, b) => a.label.localeCompare(b.label));
                if (!hosts.length) {
                    return;
                }
                const sections = hosts.map(host => {
                    const nodes = new Map(host.services.map(service => [service.id, serviceNode(host, service)]));
                    const columns = serviceColumns(serviceItems(host, serviceId => nodes.get(serviceId)));
                    const size = columnsSize(columns);
                    const title = node.kind === 'rack' ? host.label : null;
                    return { title: title, columns: columns, width: Math.max(size.width, title ? textWidth(title, true) : 0), height: (title ? serviceTitleHeight : 0) + size.height };
                });
                const rowWidth = Math.max(600, ...sections.map(section => section.width));
                let x = 0;
                let y = 0;
                let rowHeight = 0;
                let width = 0;
                sections.forEach(section => {
                    if (x > 0 && x + section.width > rowWidth) {
                        x = 0;
                        y += rowHeight + groupPadding * 2;
                        rowHeight = 0;
                    }
                    section.x = roomPadding + x;
                    section.y = roomPadding + y;
                    x += section.width + groupPadding * 2;
                    rowHeight = Math.max(rowHeight, section.height);
                    width = Math.max(width, x - groupPadding * 2);
                });
                serviceBoxes.set(node.id, { sections: sections, width: width + roomPadding * 2, height: y + rowHeight + roomPadding * 2 });
            });
        }
        // Devices without ports, like a rack, get a connection point per cable so ELK can spread the cables out instead of bunching them into one spot.
        // A line to another floor always connects to the top, since that's the way out.
        // A device with services is a card holding the device at its top and its services underneath. Its points are spread along the card's top
        // above the device, and along its bottom, since the card is wider than the device.
        const device = (node, edges) => {
            const size = sizeOf(node);
            const box = serviceBoxes.get(node.id);
            if (box) {
                const width = Math.max(size.width + cardTop * 2, box.width);
                const height = cardTop + size.height + serviceBoxGap + box.height;
                const offset = (width - size.width) / 2;
                const outOf = edges.filter(edge => edge.source === node.id && !edge.sourcePort);
                const top = [...edges.filter(edge => edge.target === node.id && !edge.targetPort).map(edge => `${edge.id}-to`), ...outOf.filter(edge => crossing.has(edge.id)).map(edge => `${edge.id}-from`)];
                const bottom = outOf.filter(edge => !crossing.has(edge.id)).map(edge => `${edge.id}-from`);
                const spread = (ids, y, side) => ids.map((id, index) => ({ id: id, x: offset + (index + 1) * size.width / (ids.length + 1), y: y, width: 0, height: 0, layoutOptions: { 'elk.port.side': side } }));
                return { id: node.id, width: width, height: height, layoutOptions: { 'elk.portConstraints': 'FIXED_POS' }, ports: [...spread(top, 0, 'NORTH'), ...spread(bottom, height, 'SOUTH')] };
            }
            if (!node.ports.length) {
                const into = edges.filter(edge => edge.target === node.id && !edge.targetPort);
                const outOf = edges.filter(edge => edge.source === node.id && !edge.sourcePort);
                return {
                    id: node.id,
                    width: size.width,
                    height: size.height,
                    layoutOptions: { 'elk.portConstraints': 'FIXED_SIDE', 'elk.nodeSize.constraints': 'PORTS MINIMUM_SIZE', 'elk.nodeSize.minimum': `(${size.width}, ${size.height})`, 'elk.spacing.portPort': '10' },
                    ports: [...into.map(edge => ({ id: `${edge.id}-to`, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'NORTH' } })), ...outOf.map(edge => ({ id: `${edge.id}-from`, width: 0, height: 0, layoutOptions: { 'elk.port.side': crossing.has(edge.id) ? 'NORTH' : 'SOUTH' } }))]
                };
            }
            return {
                id: node.id,
                width: size.width,
                height: size.height,
                layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
                ports: [
                    { id: `${node.id}-in`, x: size.width / 2, y: 0, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'NORTH' } },
                    { id: `${node.id}-out`, x: size.width / 2, y: size.height, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'SOUTH' } },
                    ...node.ports.map((port, index) => ({ id: port.id, x: portX(index), y: portY(port, size.height), width: portSize, height: portSize, layoutOptions: { 'elk.port.side': uplinkPortIds.has(port.id) ? 'NORTH' : 'SOUTH' } }))
                ]
            };
        };
        const end = (edge, nodeId) => {
            const port = nodeId === edge.source ? edge.sourcePort : edge.targetPort;
            if (port) {
                return port;
            }
            if (nodeId === edge.target && stackOfEdge.has(edge.id)) {
                const stacked = stackOfEdge.get(edge.id);
                return `${stacked.stack.id}-lane-${stacked.item.lane}`;
            }
            if (nodesById.get(nodeId).ports.length) {
                return `${nodeId}-${crossing.has(edge.id) || nodeId === edge.target ? 'in' : 'out'}`;
            }
            return `${edge.id}-${nodeId === edge.target ? 'to' : 'from'}`;
        };
        // Zigbee end devices hanging off the same parent are stacked in a column under it, like clients under a switch on the Network view.
        // The lanes run down the right of the column and each line turns into its device from that side, so the devices sit on the left.
        const stacks = new Map();
        const stackOfEdge = new Map();
        const makeStack = (parentId, edges) => {
            edges.sort((a, b) => a.source.localeCompare(b.source) || nodesById.get(a.target).label.localeCompare(nodesById.get(b.target).label));
            const leafWidth = Math.max(...edges.map(edge => sizeOf(nodesById.get(edge.target)).width));
            let y = 0;
            const items = edges.map((edge, lane) => {
                const size = sizeOf(nodesById.get(edge.target));
                const item = { edge: edge, node: nodesById.get(edge.target), lane: lane, x: leafWidth - size.width, y: y, width: size.width, height: size.height };
                y += size.height + stackGap;
                return item;
            });
            // The top device takes the lane nearest the devices so no two lines cross.
            const stack = { id: `stack-${parentId}`, items: items, laneX: lane => leafWidth + 16 + lane * laneGap, entryX: leafWidth, width: leafWidth + edges.length * laneGap + 16, height: y - stackGap };
            stacks.set(stack.id, stack);
            items.forEach(item => stackOfEdge.set(item.edge.id, { stack: stack, item: item }));
            return stack;
        };
        // Hue devices have no lines, so they're kept out of the layout and stacked in a column down the right of their room or floor, in space kept for them.
        const hueColumns = new Map();
        const needsSpace = new Set();
        const hueColumn = (id, nodes) => {
            const hue = nodes.filter(node => node.hue).sort((a, b) => a.label.localeCompare(b.label));
            if (!hue.length) {
                return null;
            }
            const column = { nodes: hue, width: Math.max(...hue.map(node => sizeOf(node).width)), height: hue.reduce((total, node) => total + sizeOf(node).height + stackGap, -stackGap) };
            hueColumns.set(id, column);
            return column;
        };
        const roomSpace = (column, top, bottom) => column ? { 'elk.padding': `[top=${top},left=16,bottom=${bottom},right=${column.width + 40}]`, 'elk.nodeSize.constraints': 'MINIMUM_SIZE', 'elk.nodeSize.minimum': `(${column.width + 56}, ${top + column.height + bottom})` } : { 'elk.padding': `[top=${top},left=16,bottom=${bottom},right=16]` };
        // Other Zigbee devices with no lines here are stacked in a column of their own at the bottom of their room or floor instead of spreading out in one long row.
        const loose = (node, edges) => zigbeeById.has(node.id) && !rawById.has(node.id) && !edges.some(edge => edge.source === node.id || edge.target === node.id);
        const contents = (id, nodes, edges) => {
            const rest = nodes.filter(node => !node.hue);
            const here = new Set(rest.map(node => node.id));
            const byParent = new Map();
            // Every end device is stacked, even an only child. Those whose parents are on other floors share one stack, grouped by parent, which their lines reach through the top of the floor.
            const away = `away-${id}`;
            edges.filter(edge => edge.zigbee && (here.has(edge.source) || crossing.has(edge.id)) && here.has(edge.target) && nodesById.get(edge.target).kind === 'client' && edges.filter(other => other.source === edge.target || other.target === edge.target).length === 1).forEach(edge => {
                const key = here.has(edge.source) ? edge.source : away;
                byParent.set(key, [...(byParent.get(key) ?? []), edge]);
            });
            const made = [...byParent].map(([parentId, list]) => makeStack(parentId, list));
            const stacked = new Set(made.flatMap(stack => stack.items.map(item => item.node.id)));
            const packed = rest.filter(node => !stacked.has(node.id) && loose(node, edges));
            const pack = { id: `loose-${id}`, layoutOptions: { 'elk.algorithm': 'box', 'elk.hierarchyHandling': 'SEPARATE_CHILDREN', 'elk.layered.layering.layerConstraint': 'LAST', 'elk.aspectRatio': '0.01', 'elk.spacing.nodeNode': '8', 'elk.padding': '[top=0,left=0,bottom=0,right=0]' }, children: packed.map(node => device(node, edges)) };
            const column = hueColumns.get(id);
            return [
                ...(column && needsSpace.has(id) ? [{ id: `space-${id}`, width: 1, height: column.height, layoutOptions: { 'elk.layered.layering.layerConstraint': 'FIRST' } }] : []),
                ...rest.filter(node => !stacked.has(node.id) && !loose(node, edges)).map(node => device(node, edges)),
                ...made.map(stack => ({ id: stack.id, width: stack.width, height: stack.height, layoutOptions: { 'elk.portConstraints': 'FIXED_POS' }, ports: stack.items.map(item => ({ id: `${stack.id}-lane-${item.lane}`, x: stack.laneX(item.lane), y: 0, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'NORTH' } })) })),
                ...(packed.length ? [pack] : [])
            ];
        };
        const room = (id, nodes, edges) => {
            const column = hueColumn(id, nodes);
            const children = contents(id, nodes, edges);
            const top = roomHeader + 20;
            const bottom = portSize + 16;
            // A room with only Hue devices has nothing for ELK to size it by, so it takes the column's size.
            const size = children.length ? {} : { width: column.width + 56, height: top + column.height + bottom };
            return { id: id, layoutOptions: { ...groupOptions, ...roomSpace(column, top, bottom) }, children: children, ...size };
        };
        // Each floor is the one child of its own root, with a port on its top edge for every line leaving it. The lines inside run from that port to the device.
        const results = await Promise.all(groups.map(async group => {
            const outside = graph.edges.filter(edge => crossing.has(edge.id) && (groupOf.get(edge.source) === group.id || groupOf.get(edge.target) === group.id));
            const run = inside => {
                const touching = [...inside, ...outside];
                const children = withRooms && group.rooms.length ? group.rooms.map(item => ({ id: `room-${item.id}`, nodes: group.nodes.filter(node => node.room === item.id) })).filter(item => item.nodes.length).map(item => room(item.id, item.nodes, touching)) : contents(group.id, group.nodes, touching);
                const floorColumn = withRooms && group.rooms.length ? null : hueColumn(group.id, group.nodes);
                return new ELK().layout({
                    id: 'root',
                    layoutOptions: { ...groupOptions, 'elk.padding': '[top=0,left=0,bottom=0,right=0]' },
                    children: [{
                        id: group.id,
                        layoutOptions: { ...groupOptions, 'elk.portConstraints': 'FIXED_SIDE', ...roomSpace(floorColumn, titleHeight + 12, withRooms && group.rooms.length ? 16 : portSize + 16) },
                        ports: outside.map(edge => ({ id: `${edge.id}@${group.id}`, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'NORTH' } })),
                        children: children
                    }],
                    edges: [
                        ...inside.map(edge => ({ id: edge.id, sources: [end(edge, edge.source)], targets: [end(edge, edge.target)] })),
                        ...outside.map(edge => ({ id: `${edge.id}@${group.id}`, sources: [`${edge.id}@${group.id}`], targets: [end(edge, groupOf.get(edge.source) === group.id ? edge.source : edge.target)] }))
                    ]
                });
            };
            const inside = graph.edges.filter(edge => groupOf.get(edge.source) === group.id && groupOf.get(edge.target) === group.id);
            // The Zigbee view is one tree already running downwards from the coordinator, so it needs no turning.
            const loose = edge => withRooms && (edge.wireless || edge.zigbee) && roomsById.get(nodesById.get(edge.source).room) !== roomsById.get(nodesById.get(edge.target).room);
            // ELK doesn't hold a room to a minimum size, so a room too short for its Hue column is laid out again with a spacer as tall as the column.
            // A floor is simply drawn taller.
            const fit = async edges => {
                const layout = await run(edges);
                const short = [];
                const check = box => (box.children ?? []).forEach(child => {
                    const column = hueColumns.get(child.id);
                    if (column && child.id !== group.id && child.height < roomHeader + 20 + column.height + 16) {
                        short.push(child.id);
                    }
                    check(child);
                });
                check(layout);
                if (!short.length) {
                    return layout;
                }
                short.forEach(id => needsSpace.add(id));
                return run(edges);
            };
            if (!inside.some(loose)) {
                return fit(inside);
            }
            // Wi-Fi and Zigbee links between rooms have no real direction, but ELK runs every line downwards and loops any line pointing back up the long way round.
            // So the floor is laid out first without them, then each one is turned to run from the higher device to the lower before the real layout.
            const first = await run(inside.filter(edge => !loose(edge)));
            const heights = new Map();
            const walk = (box, y) => (box.children ?? []).forEach(child => {
                heights.set(child.id, y + child.y + child.height / 2);
                walk(child, y + child.y);
            });
            walk(first, 0);
            return fit(inside.map(edge => loose(edge) && heights.get(edge.source) > heights.get(edge.target) ? { ...edge, source: edge.target, target: edge.source, sourcePort: edge.targetPort, targetPort: edge.sourcePort } : edge));
        }));
        return { groups: groups.map((group, index) => ({ ...group, layout: results[index] })), groupOf: groupOf, crossing: crossing, stacks: stacks, stackOfEdge: stackOfEdge, hueColumns: hueColumns, serviceBoxes: serviceBoxes };
    };

    const drawNested = (nested, layers) => {
        const floorNames = new Map(graph.floors.map(floor => [`floor-${floor.id}`, floor.name]));
        const roomNames = new Map(graph.floors.flatMap(floor => floor.rooms.map(item => [`room-${item.id}`, item.name])));
        // The cloud services get a box of their own, each provider with more than one service in a box inside it, placed after the floors.
        const cloud = graph.dependencies ? services.find(host => host.id === 'cloud' && host.services.length) : null;
        const cloudItem = (() => {
            if (!cloud) {
                return null;
            }
            const host = shownServices(cloud);
            const nodes = new Map(host.services.map(service => [service.id, serviceNode(host, service)]));
            const columns = serviceColumns(serviceItems(host, serviceId => nodes.get(serviceId)));
            const size = columnsSize(columns);
            return { id: 'cloud', cloud: true, columns: columns, width: Math.max(size.width, textWidth(cloud.label, true) * 14 / 12) + groupPadding * 2, height: titleHeight + size.height + groupPadding };
        })();
        const items = [
            ...nested.groups.map(group => {
                const box = group.layout.children[0];
                const column = nested.hueColumns.get(group.id);
                return { ...group, box: box, width: box.width, height: Math.max(box.height, column ? titleHeight + 12 + column.height + 16 : 0) };
            }),
            ...(cloudItem ? [cloudItem] : [])
        ];

        // The floors, in their saved order, then the unplaced devices and the cloud, go in rows, split wherever makes the map fill the window best.
        // Each row has lanes above it for the lines between floors. A line between floors in different rows also runs down a lane in a gutter
        // down the left of the map, from the lanes above one row to the lanes above the other.
        const crossingEdges = graph.edges.filter(edge => nested.crossing.has(edge.id));
        const rowGap = 40;
        const arrange = rows => {
            const placeOf = new Map();
            const rowOf = new Map();
            rows.forEach((row, index) => row.forEach(item => rowOf.set(item.id, index)));
            const rowsOf = edge => [rowOf.get(nested.groupOf.get(edge.source)), rowOf.get(nested.groupOf.get(edge.target))];
            // Lines spanning fewer rows take the gutter lanes nearest the floors, so the longer ones pass outside them instead of crossing.
            const crossRow = crossingEdges.filter(edge => rowsOf(edge)[0] !== rowsOf(edge)[1]).sort((x, y) => Math.abs(rowsOf(x)[0] - rowsOf(x)[1]) - Math.abs(rowsOf(y)[0] - rowsOf(y)[1]));
            const gutterLane = new Map(crossRow.map((edge, index) => [edge.id, index]));
            const gutter = crossRow.length ? 16 + crossRow.length * laneGap : 0;
            const gutterX = edgeId => gutter - 12 - gutterLane.get(edgeId) * laneGap;
            rows.forEach(row => {
                let x = gutter;
                row.forEach(item => {
                    placeOf.set(item.id, { ...item, x: x });
                    x += item.width + groupGap;
                });
            });
            const exitX = (edgeId, groupId) => {
                const place = placeOf.get(groupId);
                return place.x + place.box.ports.find(port => port.id === `${edgeId}@${groupId}`).x;
            };
            // Each line gets its own lane in the lanes above its row, or in both rows' lanes when it runs between rows. Shorter lines get the lower lanes.
            const bands = rows.map(() => []);
            const laneOf = new Map();
            const spans = crossingEdges.flatMap(edge => {
                const [from, to] = rowsOf(edge);
                const a = exitX(edge.id, nested.groupOf.get(edge.source));
                const b = exitX(edge.id, nested.groupOf.get(edge.target));
                if (from === to) {
                    return [{ key: `${edge.id}:${from}`, row: from, from: Math.min(a, b), to: Math.max(a, b) }];
                }
                const g = gutterX(edge.id);
                return [{ key: `${edge.id}:${from}`, row: from, from: g, to: a }, { key: `${edge.id}:${to}`, row: to, from: g, to: b }];
            });
            spans.sort((x, y) => (x.to - x.from) - (y.to - y.from)).forEach(span => {
                const lanes = bands[span.row];
                let lane = lanes.findIndex(taken => taken.every(other => span.to < other.from - 6 || span.from > other.to + 6));
                if (lane < 0) {
                    lane = lanes.length;
                    lanes.push([]);
                }
                lanes[lane].push(span);
                laneOf.set(span.key, lane);
            });
            let y = 0;
            let width = 0;
            const tops = rows.map((row, index) => {
                const top = y + 24 + bands[index].length * laneGap;
                row.forEach(item => placeOf.get(item.id).top = top);
                y = top + Math.max(...row.map(item => item.height)) + rowGap;
                width = Math.max(width, ...row.map(item => placeOf.get(item.id).x + item.width));
                return top;
            });
            return { places: rows.flat().map(item => placeOf.get(item.id)), placeOf: placeOf, rowsOf: rowsOf, laneY: (edgeId, row) => tops[row] - 14 - laneOf.get(`${edgeId}:${row}`) * laneGap, gutterX: gutterX, width: width, height: y - rowGap };
        };
        // Every way of splitting the order into rows is tried, keeping whichever can be drawn largest in the window, and the fewest rows on a tie.
        if (!items.length) {
            return { width: 0, height: 0 };
        }
        const area = container.getBoundingClientRect();
        let arranged = null;
        let best = -1;
        for (let mask = 0; mask < 2 ** Math.max(0, items.length - 1); mask++) {
            const rows = [[items[0]]];
            items.slice(1).forEach((item, index) => mask & (1 << index) ? rows.push([item]) : rows[rows.length - 1].push(item));
            const candidate = arrange(rows);
            const scale = Math.min(area.width / (candidate.width + 40), area.height / (candidate.height + 40)) - rows.length * 0.0001;
            if (scale > best) {
                best = scale;
                arranged = candidate;
            }
        }
        const placed = arranged.places.filter(place => !place.cloud);
        const placeOf = arranged.placeOf;

        const boxes = new Map();
        const routes = [];
        // ELK gives each line relative to the innermost box holding both its ends: the floor, or a room when both ends are in it.
        const roomOfNode = new Map();
        placed.forEach(place => (place.box.children ?? []).filter(child => roomNames.has(child.id)).forEach(child => (child.children ?? []).forEach(item => [item.id, ...(nested.stacks.get(item.id)?.items.map(stacked => stacked.node.id) ?? [])].forEach(nodeId => roomOfNode.set(nodeId, child)))));
        const stackBoxes = new Map();
        // Where each service chip and project or provider box went, for the dependency lines.
        const spots = new Map();
        const spot = (id, box) => spots.set(id, box);
        const drawServiceBox = (services, x, y) => {
            services.sections.forEach(section => {
                if (section.title) {
                    drawTitle(section.title, x + section.x, y + section.y + 13, 12, 'map-services-plate', 'map-room-title', layers.boxes);
                }
                drawServiceColumns(section.columns, x + section.x, y + section.y + (section.title ? serviceTitleHeight : 0), layers, spot);
            });
        };
        // Draws a column of Hue devices down the right of a room or floor, in the space kept for it.
        const drawHue = (containerId, right, y) => {
            const column = nested.hueColumns.get(containerId);
            let at = y;
            column?.nodes.forEach(node => {
                const size = sizeOf(node);
                drawNode(node, right - 16 - column.width, at, size.width, size.height, layers.nodes, false);
                boxes.set(node.id, { x: right - 16 - column.width, y: at, width: size.width, height: size.height });
                at += size.height + stackGap;
            });
        };
        const pointsOf = (layoutEdge, place, edge) => {
            const inRoom = edge && roomOfNode.get(edge.source) && roomOfNode.get(edge.source) === roomOfNode.get(edge.target) ? roomOfNode.get(edge.source) : null;
            const origin = { x: place.x + (inRoom?.x ?? 0), y: place.top + (inRoom?.y ?? 0) };
            return (layoutEdge?.sections ?? []).flatMap(section => [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]).map(point => ({ x: point.x + origin.x, y: point.y + origin.y }));
        };
        placed.forEach(place => {
            const floor = place.box;
            drawFrame(floorNames.get(place.id) ?? 'Unplaced', place.x, place.top, floor.width, place.height, layers.boxes);
            (floor.children ?? []).forEach(child => {
                const x = place.x + child.x;
                const y = place.top + child.y;
                // Draws a device, each device in a packed box of loose ones, or each device in a stack.
                const draw = (item, left, top) => {
                    if (item.id.startsWith('space-')) {
                        return;
                    }
                    const stack = nested.stacks.get(item.id);
                    if (stack) {
                        stackBoxes.set(item.id, { x: left + item.x, y: top + item.y });
                        stack.items.forEach(stacked => {
                            drawNode(stacked.node, left + item.x + stacked.x, top + item.y + stacked.y, stacked.width, stacked.height, layers.nodes, false);
                            boxes.set(stacked.node.id, { x: left + item.x + stacked.x, y: top + item.y + stacked.y, width: stacked.width, height: stacked.height });
                        });
                        return;
                    }
                    if (item.id.startsWith('loose-')) {
                        (item.children ?? []).forEach(inner => draw(inner, left + item.x, top + item.y));
                        return;
                    }
                    const services = nested.serviceBoxes.get(item.id);
                    if (services) {
                        // The card, with the device at its own size across the top and its services underneath.
                        const node = nodesById.get(item.id);
                        const size = sizeOf(node);
                        create('rect', { x: left + item.x, y: top + item.y, width: item.width, height: item.height, rx: 8, class: 'map-device-card' }, layers.boxes);
                        const at = { x: left + item.x + (item.width - size.width) / 2, y: top + item.y + cardTop, width: size.width, height: size.height };
                        drawNode(node, at.x, at.y, at.width, at.height, layers.nodes, false);
                        boxes.set(item.id, at);
                        drawServiceBox(services, left + item.x + (item.width - services.width) / 2, at.y + size.height + serviceBoxGap);
                        return;
                    }
                    drawNode(nodesById.get(item.id), left + item.x, top + item.y, item.width, item.height, layers.nodes, false);
                    boxes.set(item.id, { x: left + item.x, y: top + item.y, width: item.width, height: item.height });
                };
                if (roomNames.has(child.id)) {
                    drawRoom(roomNames.get(child.id), x, y, child.width, child.height, layers.boxes);
                    (child.children ?? []).forEach(item => draw(item, x, y));
                    drawHue(child.id, x + child.width, y + roomHeader + 20);
                } else {
                    draw(child, place.x, place.top);
                }
            });
            drawHue(place.id, place.x + floor.width, place.top + titleHeight + 12);
            (place.layout.edges ?? []).filter(layoutEdge => !layoutEdge.id.includes('@')).forEach(layoutEdge => {
                const edge = graph.edges.find(item => item.id === layoutEdge.id);
                const points = pointsOf(layoutEdge, place, edge);
                // A line into a stack carries on down its lane, then turns into the side of its device.
                const stacked = nested.stackOfEdge.get(edge.id);
                if (stacked && points.length && stackBoxes.has(stacked.stack.id)) {
                    const at = stackBoxes.get(stacked.stack.id);
                    const centreY = at.y + stacked.item.y + stacked.item.height / 2;
                    points.push({ x: points[points.length - 1].x, y: centreY }, { x: at.x + stacked.stack.entryX, y: centreY });
                }
                routes.push({ edge: edge, points: points });
            });
        });
        // A line between floors: from its device out of the top of the floor, across its lane, and down into the other floor to its other device.
        // Between rows, it runs across its lane above its own row to its gutter lane, along that to the lanes above the other row, then across to the other floor.
        graph.edges.filter(edge => nested.crossing.has(edge.id)).forEach(edge => {
            const half = groupId => {
                const place = placeOf.get(groupId);
                return pointsOf(place.layout.edges.find(layoutEdge => layoutEdge.id === `${edge.id}@${groupId}`), place);
            };
            const out = [...half(nested.groupOf.get(edge.source))].reverse();
            const back = half(nested.groupOf.get(edge.target));
            if (!out.length || !back.length) {
                return;
            }
            const stacked = nested.stackOfEdge.get(edge.id);
            if (stacked && stackBoxes.has(stacked.stack.id)) {
                const at = stackBoxes.get(stacked.stack.id);
                const centreY = at.y + stacked.item.y + stacked.item.height / 2;
                back.push({ x: back[back.length - 1].x, y: centreY }, { x: at.x + stacked.stack.entryX, y: centreY });
            }
            const [from, to] = arranged.rowsOf(edge);
            const y = arranged.laneY(edge.id, from);
            if (from === to) {
                routes.push({ edge: edge, points: [...out, { x: out[out.length - 1].x, y: y }, { x: back[0].x, y: y }, ...back] });
                return;
            }
            const g = arranged.gutterX(edge.id);
            const other = arranged.laneY(edge.id, to);
            routes.push({ edge: edge, points: [...out, { x: out[out.length - 1].x, y: y }, { x: g, y: y }, { x: g, y: other }, { x: back[0].x, y: other }, ...back] });
        });

        // A cable leaving the bottom of a rack only to loop round and climb past it is moved to leave from the top instead,
        // running across just above the rack to join its climb.
        const racks = new Map([...boxes].filter(([nodeId]) => nodesById.get(nodeId).kind === 'rack'));
        racks.forEach((box, rackId) => {
            const lifts = routes.map(route => {
                const atStart = route.edge.source === rackId;
                if (!atStart && route.edge.target !== rackId) {
                    return null;
                }
                const points = atStart ? route.points : [...route.points].reverse();
                const climb = points.findIndex((point, index) => index > 0 && points[index - 1].x === point.x && point.y < box.y - 12 && points[index - 1].y > box.y && (point.x < box.x || point.x > box.x + box.width));
                return climb > 0 && points[0].y >= box.y + box.height - 1 ? { route: route, atStart: atStart, points: points, climb: climb } : null;
            }).filter(lift => lift);
            // A rack has no real ports, so the cables leaving its top are spaced out in the same order as the climbs they join, which keeps them from crossing.
            [...lifts].sort((a, b) => a.points[a.climb].x - b.points[b.climb].x).forEach((lift, index) => {
                lift.points = [{ x: box.x + (index + 1) * box.width / (lifts.length + 1), y: lift.points[0].y }, ...lift.points.slice(1)];
            });
            // Each cable rises from its port, runs across at its own height and joins its climb. The heights are ordered so as few of these cross as possible.
            const between = (value, a, b) => value > Math.min(a, b) && value < Math.max(a, b);
            const cost = (upper, lower) => (between(upper.points[0].x, lower.points[0].x, lower.points[lower.climb].x) ? 1 : 0) + (between(lower.points[lower.climb].x, upper.points[0].x, upper.points[upper.climb].x) ? 1 : 0);
            const ordered = [];
            lifts.forEach(lift => {
                let best = 0;
                let bestCost = Infinity;
                for (let at = 0; at <= ordered.length; at++) {
                    const total = ordered.slice(0, at).reduce((sum, other) => sum + cost(other, lift), 0) + ordered.slice(at).reduce((sum, other) => sum + cost(lift, other), 0);
                    if (total < bestCost) {
                        best = at;
                        bestCost = total;
                    }
                }
                ordered.splice(best, 0, lift);
            });
            ordered.forEach((lift, order) => {
                const across = box.y - 12 - (ordered.length - 1 - order) * laneGap;
                const start = lift.points[0];
                const join = { x: lift.points[lift.climb].x, y: across };
                const points = [{ x: start.x, y: box.y }, { x: start.x, y: across }, join, ...lift.points.slice(lift.climb)];
                lift.route.points = lift.atStart ? points : points.reverse();
            });
        });
        routes.forEach(route => drawEdge(route.edge, route.points, layers.edges));

        if (cloudItem) {
            const place = placeOf.get('cloud');
            drawFrame(cloud.label, place.x, place.top, place.width, place.height, layers.boxes);
            drawServiceColumns(place.columns, place.x + groupPadding, place.top + titleHeight, layers, spot);
        }

        // An end device's Zigbee link to another room, and a dependency between services, are only shown while something at either end is selected.
        // The arc runs from the top of one to the top of the other, rising only as high as the distance needs. When one is mostly above the other,
        // it leaves the upper one's bottom and bows out to the side instead.
        const arcBetween = (a, b) => {
            const centre = box => box.x + box.width / 2;
            const across = Math.abs(centre(b) - centre(a));
            if (across >= Math.abs(b.y - a.y)) {
                // The curve's highest point is a quarter of the way from its ends to the apex, and it shouldn't leave the top of the map.
                const apex = Math.max(Math.min(a.y, b.y) - Math.max(30, across * 0.25), (8 - 0.25 * Math.min(a.y, b.y)) / 0.75);
                return [{ x: centre(a), y: a.y }, { x: centre(a), y: apex }, { x: centre(b), y: apex }, { x: centre(b), y: b.y }];
            }
            const [upper, lower] = a.y < b.y ? [a, b] : [b, a];
            const from = { x: centre(upper), y: upper.y + upper.height };
            const to = { x: centre(lower), y: lower.y };
            const down = to.y - from.y;
            const bow = (to.x >= from.x ? 1 : -1) * Math.max(40, down * 0.2);
            const curve = [from, { x: from.x + bow, y: from.y + down / 3 }, { x: to.x + bow, y: to.y - down / 3 }, to];
            // Kept running from the first box to the second, so an arrow at its end points the right way.
            return upper === a ? curve : curve.reverse();
        };
        const curveD = curve => `M ${curve[0].x} ${curve[0].y} C ${curve[1].x} ${curve[1].y}, ${curve[2].x} ${curve[2].y}, ${curve[3].x} ${curve[3].y}`;
        (graph.zigbeeArcs ?? []).filter(edge => boxes.has(edge.source) && boxes.has(edge.target)).forEach(edge => {
            const curve = arcBetween(boxes.get(edge.source), boxes.get(edge.target));
            const group = create('g', { class: 'map-edge zigbee map-hover-arc' + (edge.online ? '' : ' offline'), 'data-edge': edge.id }, layers.trunks);
            traced(create('path', { d: curveD(curve), class: 'map-edge-line', stroke: colours.zigbee }, group), curvePoints(...curve));
        });
        const dependencies = (graph.dependencies ?? []).filter(link => spots.has(link.source) && spots.has(link.target));
        if (dependencies.length) {
            const marker = create('marker', { id: 'dependency-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, create('defs', {}, layers.trunks));
            create('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'dependency-arrow' }, marker);
        }
        dependencies.forEach(link => {
            const curve = arcBetween(spots.get(link.source), spots.get(link.target));
            const group = create('g', { class: 'map-edge dependency map-hover-arc', 'data-edge': link.id }, layers.trunks);
            traced(create('path', { d: curveD(curve), class: 'map-edge-line', 'marker-end': 'url(#dependency-arrow)' }, group), curvePoints(...curve));
        });
        // A tunnel's lines start at its cloudflared service's chip, or at its device or rack when it has none.
        const spotOf = itemId => spots.get(itemId) ?? boxes.get(itemId);
        (graph.tunnelLinks ?? []).filter(link => spotOf(link.source) && spotOf(link.target)).forEach(link => {
            const curve = arcBetween(spotOf(link.source), spotOf(link.target));
            const group = create('g', { class: 'map-edge tunnel-route map-hover-arc', 'data-edge': link.id }, layers.trunks);
            traced(create('path', { d: curveD(curve), class: 'map-edge-line' }, group), curvePoints(...curve));
        });
        return { width: arranged.width, height: arranged.height };
    };

    // Floor Plan view: rooms exactly as saved, floors side by side. Each room's devices are a small tree of name-only chips, all shrunk by the same amount so every room matches.
    // Cables between rooms aren't drawn one by one; each pair of connected rooms gets a single trunk arc showing how many cables run between them.
    const drawFloorPlan = async (layers, bounds, id) => {
        const scales = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.25];
        const plans = [];
        const groupFor = async nodes => {
            const ids = new Set(nodes.map(node => node.id));
            return nodes.length ? layoutGroup({ nodes: nodes, edges: graph.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target)) }, true, null) : null;
        };
        for (const floor of graph.floors) {
            for (const item of floor.rooms) {
                const nodes = graph.nodes.filter(node => node.room === item.id);
                const availWidth = item.width * gridCell - roomPadding * 2;
                const availHeight = item.height * gridCell - roomHeader - roomPadding;
                const ids = new Set(nodes.map(node => node.id));
                const result = nodes.length ? await layoutGroup({ nodes: nodes, edges: graph.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target)) }, true, availWidth / availHeight) : null;
                plans.push({ floor: floor, room: item, key: item.id, nodes: nodes, availWidth: availWidth, availHeight: availHeight, result: result });
            }
        }
        const unplaced = graph.nodes.filter(node => !roomsById.has(node.room));
        const unplacedResult = await groupFor(unplaced);
        if (id !== renderId) {
            return false;
        }
        const scale = Math.min(1, ...plans.filter(plan => plan.result).map(plan => scales.find(candidate => plan.result.width * candidate <= plan.availWidth + 0.5 && plan.result.height * candidate <= plan.availHeight + 0.5) ?? scales[scales.length - 1]));

        // Cables between rooms, grouped by the pair of devices they join. A device in a rack is the rack here.
        const roomKey = node => roomsById.has(node.room) ? node.room : '';
        const byPair = new Map();
        // Only cables run between rooms. Wi-Fi to devices in other rooms gets one purple arc per AP and room instead.
        graph.edges.filter(edge => !edge.wireless && roomKey(nodesById.get(edge.source)) !== roomKey(nodesById.get(edge.target))).forEach(edge => {
            const keys = [edge.source, edge.target].sort();
            const key = keys.join('|');
            byPair.set(key, { keys: keys, edges: [...(byPair.get(key)?.edges ?? []), edge] });
        });
        const trunks = [...byPair.values()];
        const wifiByRoom = new Map();
        graph.edges.filter(edge => edge.wireless && roomKey(nodesById.get(edge.source)) !== roomKey(nodesById.get(edge.target))).forEach(edge => {
            const key = `${edge.source}|${roomKey(nodesById.get(edge.target))}`;
            wifiByRoom.set(key, { ap: edge.source, room: roomKey(nodesById.get(edge.target)), edges: [...(wifiByRoom.get(key)?.edges ?? []), edge] });
        });
        const wifiArcs = [...wifiByRoom.values()];
        const top = 40 + trunks.length * 14;

        // Floors side by side, then the unplaced devices, below the space the arcs need.
        const rects = new Map();
        const centres = new Map();
        let ox = groupPadding;
        const drawContent = (result, left, top) => {
            const transform = `translate(${left}, ${top}) scale(${scale})`;
            drawGroup(result, { edges: create('g', { transform: transform }, layers.edges), nodes: create('g', { transform: transform }, layers.nodes) }, true);
            result.placements.forEach(placement => centres.set(placement.node.id, { x: left + (placement.x + placement.width / 2) * scale, y: top + (placement.y + placement.height / 2) * scale, top: top + placement.y * scale, bottom: top + (placement.y + placement.height) * scale, left: left + placement.x * scale, right: left + (placement.x + placement.width) * scale }));
        };
        graph.floors.forEach(floor => {
            const floorPlans = plans.filter(plan => plan.floor === floor);
            if (!floorPlans.length) {
                return;
            }
            const width = Math.max(...floorPlans.map(plan => (plan.room.x + plan.room.width) * gridCell));
            const height = Math.max(...floorPlans.map(plan => (plan.room.y + plan.room.height) * gridCell));
            drawFrame(floor.name, ox - groupPadding, top, width + groupPadding * 2, titleHeight + height + groupPadding, layers.boxes);
            floorPlans.forEach(plan => {
                const rect = { x: ox + plan.room.x * gridCell, y: top + titleHeight + plan.room.y * gridCell, width: plan.room.width * gridCell, height: plan.room.height * gridCell };
                rects.set(plan.key, rect);
                drawRoom(plan.room.name, rect.x, rect.y, rect.width, rect.height, layers.boxes);
                if (plan.result) {
                    drawContent(plan.result, rect.x + roomPadding, rect.y + roomHeader);
                }
            });
            bounds.height = Math.max(bounds.height, top + titleHeight + height + groupPadding);
            ox += width + groupPadding * 2 + groupGap;
        });
        if (unplacedResult) {
            const rect = { x: ox, y: top + titleHeight, width: unplacedResult.width * scale + roomPadding * 2, height: unplacedResult.height * scale + roomPadding * 2 };
            rects.set('', rect);
            drawFrame('Unplaced', ox - groupPadding, top, rect.width + groupPadding * 2, titleHeight + rect.height + groupPadding, layers.boxes);
            drawContent(unplacedResult, rect.x + roomPadding, rect.y + roomPadding);
            bounds.height = Math.max(bounds.height, top + titleHeight + rect.height + groupPadding);
            ox += rect.width + groupPadding * 2 + groupGap;
        }
        bounds.width = ox - groupGap;

        // One trunk per pair of connected rooms: an arc from each room's title bar up over the floors, thicker the more cables it carries.
        const roomName = key => key ? roomsById.get(key).name : 'Unplaced';
        const anchor = key => {
            const rect = rects.get(key);
            return { x: rect.x + rect.width / 2, y: rect.y + (key ? roomHeader / 2 : roomPadding / 2) };
        };
        const drawTrunk = (trunk, from, controlA, controlB, to) => {
            const d = `M ${from.x} ${from.y} C ${controlA.x} ${controlA.y}, ${controlB.x} ${controlB.y}, ${to.x} ${to.y}`;
            const group = create('g', { class: 'map-trunk' + (trunk.wifi ? ' wifi' : ''), 'data-edges': trunk.edges.map(edge => edge.id).join(' ') }, layers.trunks);
            create('path', { d: d, class: 'map-trunk-hit' }, group);
            traced(create('path', { d: d, class: 'map-trunk-line', style: `stroke-width: ${Math.min(8, 1.5 + trunk.edges.length)}px` }, group), curvePoints(from, controlA, controlB, to));
            create('circle', { cx: from.x, cy: from.y, r: 3, class: 'map-trunk-end' }, group);
            create('circle', { cx: to.x, cy: to.y, r: 3, class: 'map-trunk-end' }, group);
            const middle = { x: 0.125 * (from.x + to.x) + 0.375 * (controlA.x + controlB.x), y: 0.125 * (from.y + to.y) + 0.375 * (controlA.y + controlB.y) };
            create('circle', { cx: middle.x, cy: middle.y, r: 9, class: 'map-trunk-badge' }, group);
            create('text', { x: middle.x, y: middle.y + 4, class: 'map-trunk-count' }, group).textContent = trunk.edges.length;
            group.addEventListener('click', event => {
                event.stopPropagation();
                if (trunk.wifi) {
                    showEdges(`${nodesById.get(trunk.wifi.ap).label} → ${roomName(trunk.wifi.room)}`, trunk.edges.map(edge => rawEdgesById.get(edge.id) ?? edge));
                } else {
                    showEdges(`${nodesById.get(trunk.keys[0]).label} ↔ ${nodesById.get(trunk.keys[1]).label}`, trunk.edges.map(edge => rawEdgesById.get(edge.id) ?? edge));
                }
                focusEdges(trunk.edges);
            });
        };

        // Cable arcs run from the top of one device up over the floors and down to the top of the other. Wider arcs fly higher so they nest instead of crossing.
        const deviceTop = id => centres.has(id) ? { x: centres.get(id).x, y: centres.get(id).top } : anchor(roomKey(nodesById.get(id)));
        const ordered = trunks.map(trunk => ({ ...trunk, from: deviceTop(trunk.keys[0]), to: deviceTop(trunk.keys[1]) })).map(trunk => trunk.from.x <= trunk.to.x ? trunk : { ...trunk, from: trunk.to, to: trunk.from }).sort((a, b) => (a.to.x - a.from.x) - (b.to.x - b.from.x));
        // Two devices mostly above one another, like a rack over the room below, get a curve bowing out to the side from the bottom of the upper one to the top of the lower one instead.
        const upright = trunk => Math.abs(trunk.to.x - trunk.from.x) < Math.abs(trunk.to.y - trunk.from.y);
        ordered.filter(trunk => !upright(trunk)).forEach((trunk, index) => {
            const apex = top - 24 - index * 14;
            drawTrunk(trunk, trunk.from, { x: trunk.from.x, y: apex }, { x: trunk.to.x, y: apex }, trunk.to);
        });
        ordered.filter(upright).forEach(trunk => {
            const [upper, lower] = [...trunk.keys].sort((a, b) => deviceTop(a).y - deviceTop(b).y);
            const from = centres.has(upper) ? { x: centres.get(upper).x, y: centres.get(upper).bottom } : deviceTop(upper);
            const to = deviceTop(lower);
            const down = to.y - from.y;
            const bow = (to.x >= from.x ? 1 : -1) * Math.max(40, Math.abs(down) * 0.2);
            drawTrunk(trunk, from, { x: from.x + bow, y: from.y + down / 3 }, { x: to.x + bow, y: to.y - down / 3 }, to);
        });

        // A Wi-Fi arc starts from the AP itself and only rises as high as the distance it covers needs. When the room is mostly below or above the AP,
        // it leaves the AP's bottom or top and bows out to the side instead.
        wifiArcs.filter(arc => centres.has(arc.ap) && rects.has(arc.room)).forEach(arc => {
            const trunk = { wifi: arc, edges: arc.edges };
            const ap = centres.get(arc.ap);
            const to = anchor(arc.room);
            const across = Math.abs(to.x - ap.x);
            if (across >= Math.abs(to.y - ap.y)) {
                const from = { x: ap.x, y: ap.top };
                const apex = Math.min(from.y, to.y) - Math.max(30, across * 0.25);
                drawTrunk(trunk, from, { x: from.x, y: apex }, { x: to.x, y: apex }, to);
                return;
            }
            const from = { x: ap.x, y: to.y > ap.y ? ap.bottom : ap.top };
            const down = to.y - from.y;
            const bow = (to.x >= ap.x ? 1 : -1) * Math.max(40, Math.abs(down) * 0.2);
            drawTrunk(trunk, from, { x: from.x + bow, y: from.y + down / 3 }, { x: to.x + bow, y: to.y - down / 3 }, to);
        });

        return true;
    };

    // The Network view can show one network at a time, picked from the box at its top left. A device is on the network when its IP is in the network's subnet.
    // A cable carries the network untagged when it's its port's native network, or tagged when the port allows it tagged and the far end is a switch, AP or gateway, or is itself on the network.
    // Switches and cables that lead to nothing on the network are left out.
    const vlanSelect = document.getElementById('vlan-select');
    const toNumber = ip => ip.split('.').reduce((total, part) => total * 256 + Number(part), 0);
    const inSubnet = (ip, subnet) => {
        const [base, bits] = subnet.split('/');
        if (!ip || !base || !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
            return false;
        }
        const size = 2 ** (32 - Number(bits ?? 32));
        return Math.floor(toNumber(ip) / size) === Math.floor(toNumber(base) / size);
    };
    const sameName = (a, b) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
    const vlanView = name => {
        const network = raw.networks.find(item => item.name === name);
        if (!network) {
            return { ...raw, nodes: [], edges: [] };
        }
        // The gateway routes every network, so it's always shown, whatever its own IP is.
        const members = new Set(raw.nodes.filter(node => node.kind === 'gateway' || inSubnet(node.ip, network.subnet)).map(node => node.id));
        // UniFi names the gateway's own ports' networks differently, like LAN for Default, so a native network that matches no known network counts as the default one.
        const defaultName = raw.networks.find(item => !item.vlanId)?.name;
        const nativeOf = port => raw.networks.some(item => sameName(item.name, port.network)) ? port.network : defaultName;
        let edges = raw.edges.map(edge => {
            const target = rawById.get(edge.target);
            if (edge.wireless) {
                return members.has(edge.target) ? edge : null;
            }
            const port = portsById.get(edge.sourcePort);
            if (!port) {
                return null;
            }
            if (sameName(nativeOf(port), name)) {
                return edge;
            }
            return port.tagged.some(tagged => sameName(tagged, name)) && (isInfrastructure(target) || members.has(edge.target)) ? { ...edge, tagged: true } : null;
        }).filter(edge => edge);
        for (let pruned = true; pruned;) {
            const degree = new Map();
            edges.forEach(edge => [edge.source, edge.target].forEach(nodeId => degree.set(nodeId, (degree.get(nodeId) ?? 0) + 1)));
            const before = edges.length;
            edges = edges.filter(edge => [edge.source, edge.target].every(nodeId => members.has(nodeId) || degree.get(nodeId) > 1));
            pruned = edges.length < before;
        }
        const shown = new Set([...members, ...edges.flatMap(edge => [edge.source, edge.target])]);
        return { ...raw, nodes: raw.nodes.filter(node => shown.has(node.id)), edges: edges };
    };
    const allOption = document.createElement('option');
    allOption.value = '';
    allOption.textContent = 'All';
    vlanSelect.append(allOption);
    raw.networks.forEach(network => {
        const option = document.createElement('option');
        option.value = network.name;
        option.textContent = network.vlanId ? `${network.name} (VLAN ${network.vlanId})` : network.name;
        vlanSelect.append(option);
    });
    try {
        const storedVlan = localStorage.getItem('holamap.vlan');
        if (raw.networks.some(network => network.name === storedVlan)) {
            vlanSelect.value = storedVlan;
        }
    } catch (error) {
        // Storage is only a convenience for remembering the network.
    }

    // The All and Floor Plan views with the Zigbee devices that have a room; the Floor Plan leaves out their links. The coordinator sits with its host, and a device whose parent is hidden hangs off the nearest shown device above it.
    const withZigbee = (links = true) => {
        if (!zigbee?.nodes.length) {
            return collapsed;
        }
        const usb = zigbee.edges.find(edge => !edge.zigbee);
        const host = usb ? rackOf.get(usb.source) ?? usb.source : '';
        const hostNode = collapsed.nodes.find(node => node.id === host);
        const nodes = zigbee.nodes.filter(node => node.id.startsWith('z')).map(node => node.kind === 'coordinator' && !roomsById.has(node.room) && hostNode ? { ...node, room: hostNode.room } : node).filter(node => roomsById.has(node.room));
        const cable = hostNode && nodes.some(node => node.id === usb.target) ? [{ ...usb, source: host }] : [];
        if (!links) {
            return { ...collapsed, nodes: [...collapsed.nodes, ...nodes], edges: [...collapsed.edges, ...cable] };
        }
        // Only the ZHA mesh is linked up here. Hue devices all hang straight off the bridge, which says nothing about the mesh, so they're left unlinked.
        const shown = new Set(nodes.map(node => node.id));
        const linkTo = new Map(zigbee.edges.filter(edge => edge.zigbee && edge.source.startsWith('z')).map(edge => [edge.target, edge]));
        const shownParent = id => {
            let current = linkTo.get(id)?.source;
            while (current && !shown.has(current)) {
                current = linkTo.get(current)?.source;
            }
            return current;
        };
        const edges = nodes.filter(node => shownParent(node.id)).map(node => ({ ...linkTo.get(node.id), source: shownParent(node.id) }));
        const roomOf = new Map(nodes.map(node => [node.id, node.room]));
        // Links inside a room, and the backbone between the coordinator and routers, are laid out with everything else like cables.
        // An end device's link to another room is left for an arc that only shows on hover.
        const kindOf = new Map(nodes.map(node => [node.id, node.kind]));
        const laidOut = edge => roomOf.get(edge.source) === roomOf.get(edge.target) || kindOf.get(edge.target) !== 'client';
        return { ...collapsed, nodes: [...collapsed.nodes, ...nodes], edges: [...collapsed.edges, ...edges.filter(laidOut), ...cable], zigbeeArcs: edges.filter(edge => !laidOut(edge)) };
    };

    // The Zigbee view on its own. A coordinator without a room is put in its host's room so it lands on the right floor.
    // Hue devices are shown on their floors without links, since the bridge says nothing about its mesh.
    // The picker at its top left shows both networks, just ZHA, or just the Hue Bridge and its devices.
    const zigbeeSelect = document.getElementById('zigbee-select');
    const zigbeeView = () => {
        const host = zigbee.nodes.find(node => node.id === zigbee.edges.find(edge => !edge.zigbee)?.source);
        // The Hue Bridge is the one coordinator that's a device on the map rather than a Zigbee device of its own.
        const isHue = node => node.hue || (node.kind === 'coordinator' && !node.id.startsWith('z'));
        const nodes = zigbee.nodes.filter(node => zigbeeSelect.value === 'hue' ? isHue(node) : zigbeeSelect.value === 'zha' ? !isHue(node) : true);
        const shown = new Set(nodes.map(node => node.id));
        return { ...raw, nodes: nodes.map(node => node.kind === 'coordinator' && !roomsById.has(node.room) && host ? { ...node, room: host.room } : node), edges: zigbee.edges.filter(edge => (!edge.zigbee || edge.source.startsWith('z')) && shown.has(edge.source) && shown.has(edge.target)) };
    };
    try {
        const storedZigbee = localStorage.getItem('holamap.zigbee');
        if ([...zigbeeSelect.options].some(option => option.value === storedZigbee)) {
            zigbeeSelect.value = storedZigbee;
        }
    } catch (error) {
        // Storage is only a convenience for remembering the choice.
    }

    // The Services view: each host as a box holding its services. Containers from the same Docker Compose project share a box inside the host, titled with the project.
    // Services and project boxes fill columns top to bottom, about ten chips tall, in name order.
    // A project with just one container shows as a chip named after the project, since its container can have a generic name like postgres.
    // A service named the same as a group on its host, like the Api app and its routes, is the group's box itself, so it isn't drawn again as a chip.
    // Picking a category shows its services, the services they link to, and only the links touching its own.
    const servicesSelect = document.getElementById('services-select');
    try {
        const storedServices = localStorage.getItem('holamap.services');
        if ([...servicesSelect.options].some(option => option.value === storedServices)) {
            servicesSelect.value = storedServices;
        }
    } catch (error) {
        // Storage is only a convenience for remembering the category.
    }
    const servicesView = () => {
        const category = servicesSelect.value;
        const chosen = new Set(services.flatMap(host => host.services.filter(service => !category || service.category === category).map(service => service.id)));
        const links = serviceLinks.filter(link => !category || chosen.has(link.source) || chosen.has(link.target));
        const shown = new Set([...chosen, ...links.flatMap(link => [link.source, link.target])]);
        // A linked service that's a group's box itself, like Api, brings its whole group, so the line has a box to end at.
        services.forEach(host => host.services.filter(service => shown.has(service.id) && !service.group).forEach(service => host.services.filter(other => other.group === service.label).forEach(other => shown.add(other.id))));
        const hosts = services.map(host => ({ ...host, services: host.services.filter(service => shown.has(service.id)) })).filter(host => host.services.length).map(shownServices);
        return { ...raw, nodes: hosts.flatMap(host => host.services.map(service => serviceNode(host, service))), edges: serviceEdges(links), hosts: hosts };
    };

    // A service as a chip. A project with just one container is named after the project, but a cloud service on its own from its provider keeps its own name,
    // since Gemini says more than Google.
    const serviceNode = (host, service) => ({
        id: service.id,
        label: service.group && service.kind !== 'Cloud' && host.services.filter(other => other.group === service.group).length === 1 ? service.group : service.label,
        kind: service.kind === 'Docker' ? 'docker' : service.kind === 'PythonScript' ? 'python' : service.kind === 'Other' ? 'other' : service.kind === 'Cloud' ? 'cloud' : service.kind === 'Device' ? 'hardware' : service.mine ? 'app' : 'service',
        online: service.online,
        room: '',
        rack: '',
        ports: []
    });
    // A host's services as they're drawn: a service that's its group's box itself, like the Api app and its routes, isn't drawn again as a chip.
    const shownServices = host => {
        const groups = new Set(host.services.map(service => service.group).filter(group => group));
        return { ...host, services: host.services.filter(service => service.group || !groups.has(service.label)) };
    };
    // Links as lines between drawn things. A link to a service that's its group's box itself, like Api, ends at the box.
    const serviceEnds = () => {
        const ends = new Map();
        services.forEach(host => host.services.forEach(service => ends.set(service.id, !service.group && host.services.some(other => other.group === service.label) ? serviceGroupId(host.id, service.label) : service.id)));
        return ends;
    };
    const serviceEdges = links => {
        const ends = serviceEnds();
        return links.filter(link => ends.has(link.source) && ends.has(link.target)).map(link => ({ ...link, source: ends.get(link.source), target: ends.get(link.target), online: true }));
    };

    // A host's services and Compose project or cloud provider boxes, as items sized to fill columns.
    const serviceItems = (host, nodeOf) => {
        const counts = new Map();
        host.services.filter(service => service.group).forEach(service => counts.set(service.group, (counts.get(service.group) ?? 0) + 1));
        const items = [];
        host.services.forEach(service => {
            const node = nodeOf(service.id);
            if (counts.get(service.group) > 1) {
                let item = items.find(entry => entry.group === service.group);
                if (!item) {
                    item = { group: service.group, groupId: serviceGroupId(host.id, service.group), label: service.group, nodes: [] };
                    items.push(item);
                }
                item.nodes.push(node);
            } else {
                items.push({ label: node.label, nodes: [node] });
            }
        });
        items.sort((a, b) => a.label.localeCompare(b.label));
        items.forEach(item => {
            const chipWidth = Math.max(...item.nodes.map(node => chipSize(node).width));
            item.width = item.group ? Math.max(chipWidth, textWidth(item.label, true) + 16) + roomPadding * 2 : chipWidth;
            item.height = item.group ? roomHeader + item.nodes.length * (chipHeight + stackGap) - stackGap + roomPadding : chipHeight;
        });
        return items;
    };

    // Items fill columns top to bottom, about ten chips tall.
    const serviceColumnHeight = 10 * (chipHeight + stackGap) - stackGap;
    const serviceColumns = items => {
        const columns = [];
        items.forEach(item => {
            const column = columns[columns.length - 1];
            if (column && column.height + stackGap + item.height <= serviceColumnHeight) {
                column.items.push(item);
                column.height += stackGap + item.height;
            } else {
                columns.push({ items: [item], height: item.height });
            }
        });
        columns.forEach(column => column.width = Math.max(...column.items.map(item => item.width)));
        return columns;
    };
    const columnsSize = columns => ({ width: columns.reduce((sum, column) => sum + column.width, 0) + (columns.length - 1) * groupPadding, height: Math.max(...columns.map(column => column.height)) });
    // Each chip and project box keeps its own width, lined up on the left of its column. Spotted, when given, hears where each chip and project box went.
    const drawServiceColumns = (columns, left, top, layers, spotted) => {
        let x = left;
        columns.forEach(column => {
            let y = top;
            column.items.forEach(entry => {
                if (entry.group) {
                    drawRoom(entry.label, x, y, entry.width, entry.height, layers.boxes);
                    spotted?.(entry.groupId, { x: x, y: y, width: entry.width, height: entry.height });
                    entry.nodes.forEach((node, row) => {
                        const spot = { x: x + roomPadding, y: y + roomHeader + row * (chipHeight + stackGap), width: chipSize(node).width, height: chipHeight };
                        drawNode(node, spot.x, spot.y, spot.width, spot.height, layers.nodes, true);
                        spotted?.(node.id, spot);
                    });
                } else {
                    drawNode(entry.nodes[0], x, y, entry.width, chipHeight, layers.nodes, true);
                    spotted?.(entry.nodes[0].id, { x: x, y: y, width: entry.width, height: chipHeight });
                }
                y += entry.height + stackGap;
            });
            x += column.width + groupPadding;
        });
    };

    // The Cloudflare view: each tunnel, the domains it serves, their public hostnames, and the service each hostname reaches, labelled with its host.
    // A domain has one chip, split into a section per tunnel using it. Each tunnel's line comes in on the left of its section and its hostnames leave from the right,
    // so each hostname still shows which tunnel it goes through. A hostname with no service found stands alone. Clicking a line shows whatever it leads to.
    const zonesById = new Map();
    const zoneOf = hostname => hostname.split('.').slice(hostname.endsWith('.co.uk') ? -3 : -2).join('.');
    const cloudflareView = () => {
        const nodes = [];
        const edges = [];
        const reached = new Set();
        const plain = { room: '', rack: '', ports: [] };
        zonesById.clear();
        tunnels.forEach(tunnel => tunnel.routes.forEach(route => {
            const zoneId = `zone:${zoneOf(route.hostname)}`;
            const zone = zonesById.get(zoneId) ?? { id: zoneId, name: zoneOf(route.hostname), tunnels: [] };
            if (!zone.tunnels.includes(tunnel)) {
                zone.tunnels.push(tunnel);
            }
            zonesById.set(zoneId, zone);
        }));
        [...zonesById.values()].sort((a, b) => a.name.localeCompare(b.name)).forEach(zone => nodes.push({ ...plain, id: zone.id, label: zone.name, kind: 'zone', online: true }));
        tunnels.forEach(tunnel => {
            nodes.push({ ...plain, id: tunnel.id, label: tunnel.name, kind: 'tunnel', online: tunnel.status === 'healthy' });
            [...new Set(tunnel.routes.map(route => `zone:${zoneOf(route.hostname)}`))].forEach(zoneId => edges.push({ id: `${zoneId}:in:${tunnel.id}`, source: tunnel.id, target: zoneId, targetSection: tunnel.id, online: true, route: true, focus: zoneId }));
            tunnel.routes.forEach(route => {
                nodes.push({ ...plain, id: route.id, label: `${route.hostname}${route.path}`, kind: 'domain', online: true });
                edges.push({ id: `${route.id}:in`, source: `zone:${zoneOf(route.hostname)}`, sourceSection: tunnel.id, target: route.id, online: true, route: true, focus: route.id });
                if (servicesById.has(route.service)) {
                    reached.add(route.service);
                    edges.push({ id: `${route.id}:out`, source: route.id, target: route.service, online: true, route: true, focus: route.id });
                }
            });
        });
        // Services from the same Compose project on the same host share a box titled with the project and host, as on the Services view.
        const boxes = new Map();
        const projectOf = service => service.group && service.kind !== 'Cloud' ? serviceGroupId(service.host.id, service.group) : null;
        [...reached].map(serviceId => servicesById.get(serviceId)).filter(service => projectOf(service) && [...reached].filter(other => projectOf(servicesById.get(other)) === projectOf(service)).length > 1).forEach(service => {
            const box = boxes.get(projectOf(service)) ?? { id: projectOf(service), label: `${service.group} · ${service.host.label}`, members: [] };
            box.members.push(service.id);
            boxes.set(box.id, box);
        });
        const boxed = new Set([...boxes.values()].flatMap(box => box.members));
        reached.forEach(serviceId => {
            const service = servicesById.get(serviceId);
            const node = serviceNode(service.host, service);
            nodes.push({ ...node, label: boxed.has(serviceId) ? service.label : `${node.label} · ${service.host.label}` });
        });
        return { ...raw, nodes: nodes, edges: edges, boxes: [...boxes.values()] };
    };
    // Laid out by ELK left to right: tunnels, then domains, then hostnames, then services, with each project box holding its services.
    const drawCloudflare = async (layers, bounds, id) => {
        const chip = node => ({ id: node.id, ...chipSize(node), layoutOptions: { 'elk.alignment': 'LEFT' } });
        const boxed = new Set(graph.boxes.flatMap(box => box.members));
        // A domain used by more than one tunnel is taller, with a section per tunnel under its name, labelled with the tunnel, and a point in and a point out at the middle of each.
        const sectionHeight = 18;
        const zoneSize = node => {
            const zone = zonesById.get(node.id);
            const size = chipSize(node);
            return zone.tunnels.length > 1 ? { width: Math.max(size.width, roundUp(Math.max(...zone.tunnels.map(tunnel => textWidth(tunnel.name) * 11 / 12)) + 16, 8)), height: chipHeight + zone.tunnels.length * sectionHeight } : size;
        };
        const sectionY = (zone, index) => zone.tunnels.length > 1 ? chipHeight + index * sectionHeight + sectionHeight / 2 : chipHeight / 2;
        const zoneChip = node => {
            const zone = zonesById.get(node.id);
            const size = zoneSize(node);
            const ports = zone.tunnels.flatMap((tunnel, index) => [
                { id: `${node.id}>in>${tunnel.id}`, x: 0, y: sectionY(zone, index), width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } },
                { id: `${node.id}>out>${tunnel.id}`, x: size.width, y: sectionY(zone, index), width: 0, height: 0, layoutOptions: { 'elk.port.side': 'EAST' } }
            ]);
            return { id: node.id, ...size, ports: ports, layoutOptions: { 'elk.alignment': 'LEFT', 'elk.portConstraints': 'FIXED_POS' } };
        };
        const layout = await new ELK().layout({
            id: 'root',
            layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL', 'elk.hierarchyHandling': 'INCLUDE_CHILDREN', 'elk.layered.spacing.nodeNodeBetweenLayers': '80', 'elk.spacing.nodeNode': '10', 'elk.spacing.edgeEdge': '8', 'elk.layered.thoroughness': '25', 'elk.padding': '[top=0,left=0,bottom=0,right=0]' },
            children: [
                ...graph.nodes.filter(node => !boxed.has(node.id)).map(node => node.kind === 'zone' ? zoneChip(node) : chip(node)),
                ...graph.boxes.map(box => ({ id: box.id, layoutOptions: { 'elk.direction': 'RIGHT', 'elk.alignment': 'LEFT', 'elk.spacing.nodeNode': String(stackGap), 'elk.padding': `[top=${roomHeader},left=${roomPadding},bottom=${roomPadding},right=${roomPadding}]` }, children: box.members.map(member => chip(nodesById.get(member))) }))
            ],
            edges: graph.edges.map(edge => ({ id: edge.id, sources: [edge.sourceSection ? `${edge.source}>out>${edge.sourceSection}` : edge.source], targets: [edge.targetSection ? `${edge.target}>in>${edge.targetSection}` : edge.target] }))
        });
        if (id !== renderId) {
            return false;
        }
        // ELK places each box relative to the one holding it, and each line relative to the box it names as its container.
        const placed = new Map();
        const walk = (box, x, y) => (box.children ?? []).forEach(child => {
            placed.set(child.id, { x: x + child.x, y: y + child.y, width: child.width, height: child.height });
            walk(child, x + child.x, y + child.y);
        });
        walk(layout, 0, 0);
        (layout.edges ?? []).forEach(layoutEdge => {
            const edge = graph.edges.find(item => item.id === layoutEdge.id);
            const origin = placed.get(layoutEdge.container) ?? { x: 0, y: 0 };
            (layoutEdge.sections ?? []).forEach(section => {
                const clean = tidy([section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(point => ({ x: point.x + origin.x, y: point.y + origin.y })));
                const group = create('g', { class: 'map-edge tunnel-route', 'data-edge': edge.id }, layers.edges);
                create('path', { d: roundedPath(clean), class: 'map-edge-hit' }, group);
                traced(create('path', { d: roundedPath(clean), class: 'map-edge-line' }, group), clean);
                group.addEventListener('click', event => {
                    event.stopPropagation();
                    showDevice(edge.focus);
                    focusNode(edge.focus);
                });
            });
        });
        graph.boxes.forEach(box => {
            const at = placed.get(box.id);
            drawRoom(box.label, at.x, at.y, at.width, at.height, layers.boxes);
        });
        graph.nodes.forEach(node => {
            const at = placed.get(node.id);
            drawNode(node, at.x, at.y, at.width, node.kind === 'zone' ? chipHeight : at.height, layers.nodes, true);
            // A split domain carries on below its name, with a line between each tunnel's section.
            const zone = zonesById.get(node.id);
            if (zone && zone.tunnels.length > 1) {
                const group = layers.nodes.lastElementChild;
                group.querySelector('.map-node-box').setAttribute('height', at.height);
                zone.tunnels.forEach((tunnel, index) => {
                    create('line', { x1: 0, y1: chipHeight + index * sectionHeight, x2: at.width, y2: chipHeight + index * sectionHeight, class: 'map-zone-divider' }, group);
                    create('text', { x: at.width / 2, y: chipHeight + index * sectionHeight + sectionHeight / 2 + 4, class: 'map-zone-section' }, group).textContent = tunnel.name;
                });
            }
        });
        bounds.width = layout.width;
        bounds.height = layout.height;
        return true;
    };

    // The Firewall view: each zone a box holding its devices, the Internet a chip, and a line for each rule between the zones or devices it names.
    // Zones allowed out to the Internet by default get an Internet tag instead of a line, so only traffic coming in from the Internet is drawn.
    // A device a rule names that the map doesn't otherwise show, like a speaker on Wi-Fi with no room, joins the rule's zone.
    const firewallView = () => {
        const nodes = [];
        const plain = { room: '', rack: '', ports: [] };
        const internet = firewall.zones.find(zone => zone.internet);
        if (internet) {
            nodes.push({ ...plain, id: internet.id, label: internet.name, kind: 'internet', online: true });
        }
        const boxes = new Map(firewall.zones.filter(zone => !zone.internet).map(zone => [zone.id, { id: zone.id, label: zone.name, members: [], linked: [], internet: false }]));
        const placed = new Map();
        const labels = new Map();
        raw.nodes.forEach(node => {
            const zone = firewallZoneOf(node);
            if (zone && boxes.has(zone.id)) {
                placed.set(node.id, zone.id);
            }
        });
        firewall.rules.flatMap(rule => [rule.source, rule.destination]).filter(end => end.device && boxes.has(end.zone)).forEach(end => {
            labels.set(end.device, end.label);
            if (!placed.has(end.device)) {
                placed.set(end.device, end.zone);
            }
        });
        const endId = end => end.device && placed.has(end.device) ? end.device : end.zone;
        const lines = [];
        firewall.rules.forEach(rule => {
            if (internet && rule.default && rule.action === 'Allow' && rule.destination.zone === internet.id && !rule.source.device && boxes.has(rule.source.zone)) {
                boxes.get(rule.source.zone).internet = true;
                return;
            }
            const line = { id: rule.id, source: endId(rule.source), target: endId(rule.destination), rule: rule, online: true };
            // A line from a device to its own zone's box, or the other way, would loop inside the box, so it's left to the details.
            if (line.source !== line.target && placed.get(line.source) !== line.target && placed.get(line.target) !== line.source) {
                lines.push(line);
            }
        });
        const linked = new Set(lines.flatMap(line => [line.source, line.target]));
        [...placed.entries()].map(([nodeId, zoneId]) => [rawById.get(nodeId) ?? { id: nodeId, label: labels.get(nodeId) ?? 'Unknown', kind: 'client', online: true }, zoneId]).sort(([a], [b]) => a.label.localeCompare(b.label)).forEach(([node, zoneId]) => {
            nodes.push({ ...plain, ...node, ports: [] });
            boxes.get(zoneId)[linked.has(node.id) ? 'linked' : 'members'].push(node.id);
        });
        return { ...raw, nodes: nodes, edges: lines, boxes: [...boxes.values()], placed: placed };
    };
    // Laid out by hand: Internal, which nearly every rule points at, across the bottom, the other zones and the Internet in a row above it, and the lines running through the channel between.
    // The row above and the devices with lines are ordered so lines cross as little as possible: each zone sits over the devices its lines go to, and each device under the zones its lines come from.
    // Every line drops from its source to a track of its own in the channel, runs across, and goes straight into its destination, square-cornered like the cables on the other views.
    // Rules with the same destination, ports and action share the last stretch into it, labelled once.
    // Lines for a whole zone come out of or go into the side of its box, in their own colour, so they can't be mistaken for lines to the device above them.
    const drawFirewall = async (layers, bounds) => {
        // The gap after each item in the top row, widened later to fit the lanes of the zone lines running down between them.
        const gapAfter = new Map();
        const hub = graph.boxes.find(box => box.label === 'Internal') ?? graph.boxes.toSorted((a, b) => graph.edges.filter(edge => graph.placed.get(edge.target) === b.id || edge.target === b.id).length - graph.edges.filter(edge => graph.placed.get(edge.target) === a.id || edge.target === a.id).length)[0];
        const internet = graph.nodes.find(node => node.kind === 'internet');
        const zoneOf = itemId => graph.placed.get(itemId) ?? itemId;
        // Each box's size, from its grid of chips: three columns, or five for the hub, all as wide as the widest chip.
        const tagWidth = 58;
        const sized = box => {
            const count = box.linked.length + box.members.length;
            const columns = Math.max(1, Math.min(box === hub ? 5 : 3, count));
            const cell = Math.max(0, ...[...box.linked, ...box.members].map(member => chipSize(nodesById.get(member)).width));
            const rows = Math.ceil(box.linked.length / columns) + Math.ceil(box.members.length / columns);
            const width = Math.max(roundUp(textWidth(box.label, true) + 24 + (box.internet ? tagWidth : 0), 8), columns * cell + (columns - 1) * stackGap + 2 * roomPadding);
            return { ...box, columns: columns, cell: cell, width: width, height: roomHeader + Math.max(1, rows) * (chipHeight + stackGap) - stackGap + roomPadding };
        };
        let top = [...(internet ? [{ id: internet.id, chip: true, ...chipSize(internet) }] : []), ...graph.boxes.filter(box => box !== hub).map(sized)];
        const bottom = hub ? sized(hub) : null;
        const topHeight = Math.max(0, ...top.map(item => item.height));
        let width = 0;
        const spots = new Map();
        const centreX = itemId => {
            const spot = spots.get(itemId) ?? spots.get(zoneOf(itemId));
            return spot ? spot.x + spot.width / 2 : 0;
        };
        const otherEnds = itemId => graph.edges.filter(edge => edge.source === itemId || edge.target === itemId).map(edge => edge.source === itemId ? edge.target : edge.source);
        const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
        const placeTop = () => {
            const topWidth = top.reduce((sum, item, index) => sum + item.width + (index < top.length - 1 ? gapAfter.get(item.id) ?? 40 : 0), 0);
            width = Math.max(topWidth, bottom?.width ?? 0);
            let x = (width - topWidth) / 2;
            top.forEach(item => {
                spots.set(item.id, { ...item, x: x, y: topHeight - item.height, facing: 1 });
                x += item.width + (gapAfter.get(item.id) ?? 40);
            });
        };
        // The chips in a box: the ones with lines in the row nearest the channel, each in the column nearest where its lines go without changing their order, then the rest.
        const placeChips = spot => {
            const wanted = member => average(otherEnds(member).map(centreX)) ?? 0;
            const linked = spot.linked.map(member => ({ member: member, x: wanted(member) })).sort((a, b) => a.x - b.x);
            const columnX = column => spot.x + roomPadding + column * (spot.cell + stackGap) + spot.cell / 2;
            const columns = [];
            if (linked.length <= spot.columns) {
                // Picks increasing columns that keep the chips as close as possible to where they want to be.
                const cost = Array.from({ length: linked.length + 1 }, () => Array(spot.columns + 1).fill(Infinity));
                const choice = Array.from({ length: linked.length + 1 }, () => Array(spot.columns + 1).fill(false));
                cost[linked.length].fill(0);
                for (let i = linked.length - 1; i >= 0; i--) {
                    for (let column = spot.columns - 1; column >= 0; column--) {
                        const take = Math.abs(columnX(column) - linked[i].x) + cost[i + 1][column + 1];
                        const skip = cost[i][column + 1];
                        cost[i][column] = Math.min(take, skip);
                        choice[i][column] = take <= skip;
                    }
                }
                for (let i = 0, column = 0; i < linked.length; column++) {
                    if (choice[i][column]) {
                        columns.push(column);
                        i++;
                    }
                }
            } else {
                linked.forEach((_, index) => columns.push(index));
            }
            const linkedRows = Math.ceil(linked.length / spot.columns);
            const restRows = Math.ceil(spot.members.length / spot.columns);
            const place = (member, rowIndex, column) => spots.set(member, { x: spot.x + roomPadding + column * (spot.cell + stackGap), y: spot.y + roomHeader + rowIndex * (chipHeight + stackGap), width: spot.cell, height: chipHeight, facing: spot.facing, chip: true, box: spot.id });
            linked.forEach((item, index) => place(item.member, spot.facing > 0 ? restRows + Math.floor(columns[index] / spot.columns) : Math.floor(columns[index] / spot.columns), columns[index] % spot.columns));
            spot.members.forEach((member, index) => place(member, spot.facing > 0 ? Math.floor(index / spot.columns) : linkedRows + Math.floor(index / spot.columns), index % spot.columns));
        };
        const channelTop = topHeight;
        const placeAll = () => {
            placeTop();
            if (bottom) {
                spots.set(bottom.id, { ...bottom, x: (width - bottom.width) / 2, y: 0, facing: -1 });
            }
            [...spots.values()].filter(spot => spot.members).forEach(placeChips);
        };
        // A few rounds of moving each zone above the average of where its lines land in the hub, and the hub's devices under their sources.
        placeAll();
        for (let round = 0; round < 4; round++) {
            const inHub = itemId => zoneOf(itemId) === hub?.id;
            const pull = item => {
                const ids = [item.id, ...(item.linked ?? [])];
                return average(ids.flatMap(itemId => otherEnds(itemId).filter(inHub).map(centreX))) ?? centreX(item.id);
            };
            top = top.map(item => ({ item: item, x: pull(item) })).sort((a, b) => a.x - b.x).map(entry => entry.item);
            placeAll();
        }

        // Lines into the same place with the same ports and action are one group. Each group, and each line's source, gets its own point along the edge facing the channel.
        const groups = new Map();
        graph.edges.forEach(edge => {
            const key = [edge.target, edge.rule.action, edge.rule.protocol, edge.rule.ports, edge.rule.return].join('|');
            groups.set(key, [...(groups.get(key) ?? []), edge]);
        });
        const points = new Map();
        const placePoints = () => {
            const attachments = new Map();
            const attach = (itemId, key, otherX) => attachments.set(itemId, [...(attachments.get(itemId) ?? []), { key: key, otherX: otherX }]);
            groups.forEach((edges, key) => {
                attach(edges[0].target, `in:${key}`, average(edges.map(edge => centreX(edge.source))));
                edges.forEach(edge => attach(edge.source, `out:${edge.id}`, centreX(edge.target)));
            });
            // Each point also knows where its box's edge is, so lines run straight in from just outside it, and which of the lines in it is, so labels can be stacked.
            // A whole zone's points are on the sides of its box instead, on the side facing the other end, each with its own lane just outside: the outermost lane meets the box furthest from the channel, so they don't cross.
            points.clear();
            attachments.forEach((list, itemId) => {
                const spot = spots.get(itemId);
                if (spot.members) {
                    [-1, 1].forEach(side => {
                        const centre = spot.x + spot.width / 2;
                        list.filter(item => side < 0 ? item.otherX < centre : item.otherX >= centre).sort((a, b) => side < 0 ? b.otherX - a.otherX : a.otherX - b.otherX).forEach((item, index) => {
                            const x = side < 0 ? spot.x : spot.x + spot.width;
                            const y = spot.facing > 0 ? spot.y + spot.height - 12 - index * 10 : spot.y + 12 + index * 10;
                            points.set(item.key, { x: x, y: y, facing: spot.facing, side: side, lane: x + side * (14 + index * 8), order: 0, box: itemId, index: index });
                        });
                    });
                    return;
                }
                const box = spots.get(spot.box) ?? spot;
                const edge = spot.facing > 0 ? box.y + box.height : box.y;
                list.sort((a, b) => a.otherX - b.otherX).forEach((item, index) => points.set(item.key, { x: spot.x + spot.width * (index + 1) / (list.length + 1), y: spot.facing > 0 ? spot.y + spot.height : spot.y, facing: spot.facing, edge: edge, order: list.filter(other => other.key.startsWith('in:')).indexOf(item) }));
            });
        };
        placePoints();
        // Widens each gap in the top row to fit the lanes either side of it, then places everything again.
        const lanes = (itemId, side) => [...points.values()].filter(point => point.box === itemId && point.side === side).length;
        top.forEach((item, index) => {
            const next = top[index + 1];
            if (next) {
                const right = lanes(item.id, 1);
                const left = lanes(next.id, -1);
                gapAfter.set(item.id, Math.max(40, (right ? 14 + (right - 1) * 8 : 0) + (left ? 14 + (left - 1) * 8 : 0) + 16));
            }
        });
        placeAll();
        placePoints();
        // The hub's zone lanes run up past the top row, so each steps further out until it's clear of every other line going up and down, and no two lines share a run.
        const taken = [...points.values()].filter(point => !(point.side && point.facing < 0)).map(point => point.side ? point.lane : point.x);
        [-1, 1].forEach(side => {
            let last = null;
            [...points.values()].filter(point => point.side === side && point.facing < 0).sort((a, b) => a.index - b.index).forEach(point => {
                let lane = last === null ? point.lane : Math.max(side * point.lane, side * (last + side * 8)) * side;
                while (taken.some(x => Math.abs(x - lane) < 6)) {
                    lane += side * 8;
                }
                point.lane = lane;
                taken.push(lane);
                last = lane;
            });
        });

        // Tracks: lines between two zones in the top row take the ones nearest it, shortest first. Lines between the rows follow, those heading right before those heading left,
        // each set ordered so lines heading the same way don't cross: heading right, the one starting furthest right goes highest, and heading left the one starting furthest left.
        const routes = [];
        groups.forEach((edges, key) => {
            const end = points.get(`in:${key}`);
            const join = end.side ? { x: end.lane, y: end.y, facing: end.facing, side: end.side } : { x: end.x, y: end.edge + end.facing * 18, facing: end.facing };
            edges.forEach(edge => routes.push({ edge: edge, from: points.get(`out:${edge.id}`), join: join }));
        });
        const across = routes.filter(route => route.from.facing === route.join.facing).sort((a, b) => Math.abs(a.join.x - a.from.x) - Math.abs(b.join.x - b.from.x));
        const between = routes.filter(route => route.from.facing !== route.join.facing).map(route => {
            const upper = route.from.facing > 0 ? route.from : route.join;
            const lower = route.from.facing > 0 ? route.join : route.from;
            route.upperX = upper.lane ?? upper.x;
            route.right = (lower.lane ?? lower.x) > route.upperX;
            return route;
        });
        const ordered = [...across, ...between.filter(route => route.right).sort((a, b) => b.upperX - a.upperX), ...between.filter(route => !route.right).sort((a, b) => a.upperX - b.upperX)];
        const trackGap = 10;
        const channel = 60 + ordered.length * trackGap;
        if (bottom) {
            const hubSpot = spots.get(bottom.id);
            const shift = topHeight + channel;
            [...spots.values()].filter(spot => spot === hubSpot || spot.box === bottom.id).forEach(spot => spot.y += shift);
            points.forEach(point => {
                if (point.facing < 0) {
                    point.y += shift;
                    point.edge = (point.edge ?? 0) + shift;
                }
            });
            routes.forEach(route => {
                if (route.join.facing < 0 && !route.join.shifted) {
                    route.join.y += shift;
                    route.join.shifted = true;
                }
            });
        }
        ordered.forEach((route, index) => route.track = channelTop + 30 + index * trackGap);

        // Boxes, with an Internet tag on each zone allowed out to it.
        const zoneIds = new Set(graph.boxes.map(box => box.id));
        const defs = create('defs', {}, layers.boxes);
        ['allow', 'block', 'zone'].forEach(kind => create('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: `firewall-arrow ${kind}` }, create('marker', { id: `firewall-arrow-${kind}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 9, markerHeight: 9, markerUnits: 'userSpaceOnUse', orient: 'auto' }, defs)));
        [...spots.values()].filter(spot => spot.members).forEach(spot => {
            const group = create('g', { class: 'firewall-zone', 'data-node': spot.id }, layers.boxes);
            drawRoom(spot.label, spot.x, spot.y, spot.width, spot.height, group);
            if (spot.internet) {
                create('rect', { x: spot.x + spot.width - tagWidth - 6, y: spot.y + 6, width: tagWidth, height: 16, rx: 8, class: 'firewall-tag' }, group);
                create('text', { x: spot.x + spot.width - 6 - tagWidth / 2, y: spot.y + 18, class: 'firewall-tag-text' }, group).textContent = 'Internet';
            }
            if (!spot.linked.length && !spot.members.length) {
                create('text', { x: spot.x + spot.width / 2, y: spot.y + roomHeader + chipHeight / 2 + 4, class: 'firewall-empty' }, group).textContent = 'No Devices';
            }
            group.addEventListener('click', event => {
                event.stopPropagation();
                showFirewallZone(spot.id);
                focusNode(spot.id);
            });
        });

        const lineClass = edge => `map-edge firewall-rule ${edge.rule.action === 'Allow' ? 'allow' : 'block'}${zoneIds.has(edge.target) ? ' zone' : ''}${edge.rule.return ? '' : ' one-way'}`;
        const arrow = edge => `url(#firewall-arrow-${edge.rule.action !== 'Allow' ? 'block' : zoneIds.has(edge.target) ? 'zone' : 'allow'})`;
        routes.forEach(route => {
            // A line from a zone's side first steps out to its lane.
            const start = route.from.side ? [route.from, { x: route.from.lane, y: route.from.y }] : [route.from];
            const clean = tidy([...start, { x: start.at(-1).x, y: route.track }, { x: route.join.x, y: route.track }, route.join]);
            const group = create('g', { class: lineClass(route.edge), 'data-edge': route.edge.id }, layers.edges);
            create('path', { d: roundedPath(clean), class: 'map-edge-hit' }, group);
            traced(create('path', { d: roundedPath(clean), class: 'map-edge-line' }, group), clean);
            group.addEventListener('click', event => {
                event.stopPropagation();
                showFirewallRule(route.edge.id);
                focusEdges([route.edge]);
            });
        });
        // The last stretch into each destination, shared by its group, with the arrow and the ports beside it.
        groups.forEach((edges, key) => {
            const end = points.get(`in:${key}`);
            const join = routes.find(route => route.edge === edges[0]).join;
            const stem = create('g', { class: lineClass(edges[0]), 'data-edges': edges.map(edge => edge.id).join(' ') }, layers.edges);
            const d = `M ${join.x} ${join.y} L ${end.x} ${end.y}`;
            create('path', { d: d, class: 'map-edge-hit' }, stem);
            traced(create('path', { d: d, class: 'map-edge-line', 'marker-end': arrow(edges[0]) }, stem), [join, end]);
            stem.addEventListener('click', event => {
                event.stopPropagation();
                if (edges.length > 1) {
                    showFirewallGroup(edges);
                } else {
                    showFirewallRule(edges[0].id);
                }
                focusEdges(edges);
            });
            const text = firewallPortsText(edges[0].rule);
            if (text && end.side) {
                drawTitle(text, join.x + 4, join.y - 5, 11, 'firewall-label-plate', 'firewall-label', layers.labels);
            } else if (text) {
                drawTitle(text, join.x + 5, end.facing > 0 ? join.y + 10 + end.order * 15 : join.y - 2 - end.order * 15, 11, 'firewall-label-plate', 'firewall-label', layers.labels);
            }
        });

        [...spots.entries()].filter(([itemId, spot]) => spot.chip && nodesById.has(itemId)).forEach(([itemId, spot]) => drawNode(nodesById.get(itemId), spot.x, spot.y, spot.width, spot.height, layers.nodes, true));
        bounds.width = width;
        bounds.height = topHeight + channel + (bottom?.height ?? 0);
        return true;
    };

    // The All view also gets the service links, drawn as single-style dependency lines that only show while a service at either end is selected.
    // Each tunnel also gets lines to the services it exposes, shown the same way, from its cloudflared service, or from its device when it has none.
    // A tunnel with no cloudflared service that's built into the service it exposes, like Uptime Kuma's, would only loop back to its own device, so it gets no line.
    const withServices = data => {
        if (!services) {
            return data;
        }
        const ends = serviceEnds();
        const tunnelLinks = tunnels.flatMap(tunnel => {
            const connector = services.find(host => host.id === tunnel.host)?.services.find(service => service.category === 'Cloudflare' && service.kind !== 'Cloud')?.id;
            const source = connector ?? rackOf.get(tunnel.host) ?? tunnel.host;
            const targets = [...new Set(tunnel.routes.filter(route => ends.has(route.service) && (connector || servicesById.get(route.service)?.host.id !== tunnel.host)).map(route => ends.get(route.service)))];
            return source ? targets.map(target => ({ id: `tl:${tunnel.id}:${target}`, source: source, target: target, online: true, route: true })) : [];
        });
        return { ...data, dependencies: serviceEdges(serviceLinks), tunnelLinks: tunnelLinks };
    };
    const drawServices = async (layers, bounds, id) => {
        const hostGap = 32;
        const endpoints = new Set(graph.edges.flatMap(edge => [edge.source, edge.target]));

        const itemsOf = host => serviceItems(host, serviceId => nodesById.get(serviceId));
        const columnsOf = serviceColumns;
        const sizeOfColumns = columnsSize;
        const drawColumns = (columns, left, top) => drawServiceColumns(columns, left, top, layers);

        // Hosts with a linked service are laid out by ELK, so linked services sit close together and the lines cross as little as possible.
        // Only the linked services, and the project boxes holding them, take part. The rest of each host is packed into one block beside them.
        const hosts = graph.hosts.map(host => {
            const items = itemsOf(host);
            const isLinked = item => item.nodes.some(node => endpoints.has(node.id)) || (item.group !== undefined && endpoints.has(serviceGroupId(host.id, item.group)));
            return { host: host, items: items, isLinked: isLinked, linked: items.some(isLinked) };
        });
        const linked = hosts.filter(entry => entry.linked);
        let top = 0;
        if (linked.length) {
            const blocks = new Map();
            const ids = new Set();
            // Each service has one connection point per link type on each side, so lines of the same type join there and lines of different types never share a track.
            // Services, project boxes and blocks line up on the left of their column, rather than ELK's default of lining up on the right.
            const direction = { 'elk.direction': 'RIGHT' };
            const left = { 'elk.alignment': 'LEFT' };
            const portsOn = (ports, nodeId) => ports.has(nodeId) ? { ports: ports.get(nodeId), layoutOptions: { ...left, 'elk.portConstraints': 'FIXED_SIDE' } } : { layoutOptions: left };
            const makeChildren = ports => linked.map(entry => {
                const rest = columnsOf(entry.items.filter(item => !entry.isLinked(item)));
                const block = rest.length ? { id: `block:${entry.host.id}`, ...sizeOfColumns(rest), layoutOptions: left } : null;
                if (block) {
                    blocks.set(block.id, rest);
                }
                ids.add(entry.host.id);
                return {
                    id: entry.host.id,
                    layoutOptions: { ...direction, 'elk.padding': `[top=${titleHeight},left=${groupPadding},bottom=${groupPadding},right=${groupPadding}]`, 'elk.spacing.nodeNode': '12', 'elk.layered.spacing.nodeNodeBetweenLayers': '40' },
                    children: [
                        ...entry.items.filter(entry.isLinked).map(item => {
                            if (!item.group) {
                                ids.add(item.nodes[0].id);
                                return { id: item.nodes[0].id, ...chipSize(item.nodes[0]), ...portsOn(ports, item.nodes[0].id) };
                            }
                            const groupId = serviceGroupId(entry.host.id, item.group);
                            ids.add(groupId);
                            item.nodes.forEach(node => ids.add(node.id));
                            return { id: groupId, ports: ports.get(groupId) ?? [], layoutOptions: { ...direction, ...left, 'elk.padding': `[top=${roomHeader},left=${roomPadding},bottom=${roomPadding},right=${roomPadding}]`, 'elk.spacing.nodeNode': String(stackGap), ...(ports.has(groupId) ? { 'elk.portConstraints': 'FIXED_SIDE' } : {}) }, children: item.nodes.map(node => ({ id: node.id, ...chipSize(node), ...portsOn(ports, node.id) })) };
                        }),
                        ...(block ? [block] : [])
                    ]
                };
            });
            makeChildren(new Map());
            const edges = graph.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target));
            const run = (reversed, seed) => {
                // A line leaves from its type's point on the right of one service and arrives at its type's point on the left of the other.
                const ports = new Map();
                const addPort = (nodeId, portId, side) => {
                    const list = ports.get(nodeId) ?? [];
                    if (!list.some(port => port.id === portId)) {
                        list.push({ id: portId, width: 0, height: 0, layoutOptions: { 'elk.port.side': side } });
                    }
                    ports.set(nodeId, list);
                };
                const elkEdges = edges.map(edge => {
                    const [from, to] = reversed.has(edge.id) ? [edge.target, edge.source] : [edge.source, edge.target];
                    const kind = edge.kind.toLowerCase();
                    addPort(from, `${from}>out>${kind}`, 'EAST');
                    addPort(to, `${to}>in>${kind}`, 'WEST');
                    return { id: edge.id, sources: [`${from}>out>${kind}`], targets: [`${to}>in>${kind}`] };
                });
                return new ELK().layout({
                    id: 'root',
                    layoutOptions: { ...direction, 'elk.algorithm': 'layered', 'elk.edgeRouting': 'ORTHOGONAL', 'elk.hierarchyHandling': 'INCLUDE_CHILDREN', 'elk.layered.spacing.nodeNodeBetweenLayers': '60', 'elk.layered.spacing.edgeNodeBetweenLayers': '20', 'elk.spacing.nodeNode': '32', 'elk.spacing.edgeEdge': '10', 'elk.padding': '[top=0,left=0,bottom=0,right=0]', 'elk.layered.thoroughness': '25', 'elk.randomSeed': String(seed) },
                    children: makeChildren(ports),
                    edges: elkEdges
                });
            };

            // ELK places each box relative to the one holding it, so walk down adding up the offsets.
            const placedIn = layout => {
                const placed = new Map();
                const walk = (box, x, y) => (box.children ?? []).forEach(child => {
                    placed.set(child.id, { x: x + child.x, y: y + child.y, width: child.width, height: child.height });
                    walk(child, x + child.x, y + child.y);
                });
                walk(layout, 0, 0);
                return placed;
            };

            // How tangled a layout is: each crossing counts once, plus a little for every pixel a line travels beyond the straight up-and-across distance between its ends.
            const scoreOf = layout => {
                const boxes = placedIn(layout);
                const across = [];
                const down = [];
                let detour = 0;
                (layout.edges ?? []).forEach(layoutEdge => {
                    const origin = boxes.get(layoutEdge.container) ?? { x: 0, y: 0 };
                    (layoutEdge.sections ?? []).forEach(section => {
                        const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(point => ({ x: point.x + origin.x, y: point.y + origin.y }));
                        let length = 0;
                        points.slice(1).forEach((point, index) => {
                            const before = points[index];
                            length += Math.abs(point.x - before.x) + Math.abs(point.y - before.y);
                            if (before.y === point.y) {
                                across.push({ id: layoutEdge.id, y: point.y, from: Math.min(before.x, point.x), to: Math.max(before.x, point.x) });
                            } else {
                                down.push({ id: layoutEdge.id, x: point.x, from: Math.min(before.y, point.y), to: Math.max(before.y, point.y) });
                            }
                        });
                        detour += length - Math.abs(points[points.length - 1].x - points[0].x) - Math.abs(points[points.length - 1].y - points[0].y);
                    });
                });
                const crossings = across.reduce((total, run) => total + down.filter(other => other.id !== run.id && other.x > run.from + 1 && other.x < run.to - 1 && run.y > other.from + 1 && run.y < other.to - 1).length, 0);
                return crossings + detour / 10;
            };

            // ELK's result depends a lot on its random seed, so a few seeds are tried and the tidiest kept. The winner is remembered with a fingerprint of the
            // services and links, so the next visit lays out once with it, and the search only runs again when something changes.
            // ELK also runs every line left to right, so a line pointing back to the left, like Home Assistant to Dashboard, loops right round the map.
            // So a first layout finds those lines, and they're turned round for the real one and drawn with the arrow at the other end.
            const fingerprint = JSON.stringify([makeChildren(new Map()), edges.map(edge => [edge.id, edge.source, edge.target, edge.kind])]);
            // Each category keeps its own, so switching between them doesn't search again.
            const layoutKey = `holamap.serviceLayout.${servicesSelect.value || 'all'}`;
            let remembered = null;
            try {
                remembered = JSON.parse(localStorage.getItem(layoutKey) ?? 'null');
            } catch (error) {
                remembered = null;
            }
            let layout;
            let reversed;
            if (remembered?.fingerprint === fingerprint) {
                reversed = new Set(remembered.reversed);
                layout = await run(reversed, remembered.seed);
                if (id !== renderId) {
                    return false;
                }
            } else {
                const first = placedIn(await run(new Set(), 1));
                if (id !== renderId) {
                    return false;
                }
                reversed = new Set(edges.filter(edge => first.get(edge.target).x + first.get(edge.target).width / 2 < first.get(edge.source).x).map(edge => edge.id));
                let best = null;
                for (let seed = 1; seed <= 8; seed++) {
                    const candidate = await run(reversed, seed);
                    if (id !== renderId) {
                        return false;
                    }
                    const score = scoreOf(candidate);
                    if (!best || score < best.score) {
                        best = { layout: candidate, seed: seed, score: score };
                    }
                }
                layout = best.layout;
                try {
                    localStorage.setItem(layoutKey, JSON.stringify({ fingerprint: fingerprint, seed: best.seed, reversed: [...reversed] }));
                } catch (error) {
                    // Storage is only a convenience for skipping the search next time.
                }
            }
            const placed = placedIn(layout);
            linked.forEach(entry => {
                const hostBox = placed.get(entry.host.id);
                drawFrame(entry.host.label, hostBox.x, hostBox.y, hostBox.width, hostBox.height, layers.boxes);
                entry.items.filter(entry.isLinked).forEach(item => {
                    if (item.group) {
                        const box = placed.get(serviceGroupId(entry.host.id, item.group));
                        drawRoom(item.label, box.x, box.y, box.width, box.height, layers.boxes);
                    }
                    item.nodes.forEach(node => {
                        const box = placed.get(node.id);
                        drawNode(node, box.x, box.y, box.width, box.height, layers.nodes, true);
                    });
                });
                const block = placed.get(`block:${entry.host.id}`);
                if (block) {
                    drawColumns(blocks.get(`block:${entry.host.id}`), block.x, block.y);
                }
            });

            // A line comes back relative to the box ELK names as its container: a project box, a host, or the whole map.
            const defs = create('defs', {}, layers.edges);
            // One arrowhead per link type, in the type's colour.
            ['other', 'database', 'signin', 'notification', 'api', 'monitoring', 'media', 'device', 'email'].forEach(kind => {
                const marker = create('marker', { id: `service-arrow-${kind}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, defs);
                create('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: `service-arrow link-${kind}` }, marker);
            });
            // A line that leaves a service and then jogs a few pixels to its track starts level with the track instead, when the track is within the service's height.
            // Lines sharing a point are left alone, so lines of the same type still join there. The same goes for the end of a line.
            // A line is never moved onto another of the service's points, or onto a stretch of another line.
            const same = (a, b) => Math.abs(a - b) < 0.5;
            const pointsOf = layoutEdge => {
                const origin = placed.get(layoutEdge.container) ?? { x: 0, y: 0 };
                return (layoutEdge.sections ?? []).map(section => [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(point => ({ x: point.x + origin.x, y: point.y + origin.y })));
            };
            const routes = (layout.edges ?? []).flatMap(layoutEdge => pointsOf(layoutEdge).map(points => ({ layoutEdge: layoutEdge, kind: edges.find(item => item.id === layoutEdge.id).kind, ends: [layoutEdge.sources[0], layoutEdge.targets[0]].map(port => port.split('>')[0]), points: points })));

            // A line going into a host or project box sometimes enters the box's edge well above or below its service, then doubles back inside it.
            // Such a line is redrawn the short way, out along its own row, down one of the uprights it already used, and across to its service,
            // as long as that doesn't run through a service or along a line of another type. Lines sharing an end with it may share its track, as they join anyway.
            const leaves = [...placed].filter(([key]) => ids.has(key) && !linked.some(entry => entry.host.id === key) && !key.startsWith('group:') || key.startsWith('block:')).map(([key, box]) => ({ ...box, id: key }));
            const segmentsOf = points => points.slice(1).map((point, index) => ({ a: points[index], b: point }));
            const lengthOf = points => segmentsOf(points).reduce((total, segment) => total + Math.abs(segment.b.x - segment.a.x) + Math.abs(segment.b.y - segment.a.y), 0);
            // The shorter way also has to keep clear of other services by the same gap ELK leaves, so it never runs tight along a chip's edge.
            const clearance = 10;
            const hitsService = (route, a, b) => leaves.some(box => !route.ends.includes(box.id) && Math.min(a.x, b.x) < box.x + box.width + clearance && Math.max(a.x, b.x) > box.x - clearance && Math.min(a.y, b.y) < box.y + box.height + clearance && Math.max(a.y, b.y) > box.y - clearance);
            const sharesEnd = (route, other) => route.layoutEdge.sources[0] === other.layoutEdge.sources[0] || route.layoutEdge.targets[0] === other.layoutEdge.targets[0];
            const alongOther = (route, a, b) => routes.some(other => other !== route && !sharesEnd(route, other) && segmentsOf(other.points).some(segment => {
                if (same(a.y, b.y) && same(segment.a.y, segment.b.y)) {
                    return Math.abs(segment.a.y - a.y) < 4 && Math.min(Math.max(a.x, b.x), Math.max(segment.a.x, segment.b.x)) - Math.max(Math.min(a.x, b.x), Math.min(segment.a.x, segment.b.x)) > 1;
                }
                if (same(a.x, b.x) && same(segment.a.x, segment.b.x)) {
                    return Math.abs(segment.a.x - a.x) < 4 && Math.min(Math.max(a.y, b.y), Math.max(segment.a.y, segment.b.y)) - Math.max(Math.min(a.y, b.y), Math.min(segment.a.y, segment.b.y)) > 1;
                }
                return false;
            }));
            routes.forEach(route => {
                const start = route.points[0];
                const end = route.points[route.points.length - 1];
                if (lengthOf(route.points) <= Math.abs(end.x - start.x) + Math.abs(end.y - start.y) + 1 || end.x <= start.x) {
                    return;
                }
                const uprights = [...new Set(segmentsOf(route.points).filter(segment => same(segment.a.x, segment.b.x)).map(segment => segment.a.x))].filter(x => x > start.x + 5 && x < end.x - 5);
                const candidates = same(start.y, end.y) ? [[start, end]] : uprights.map(x => [start, { x: x, y: start.y }, { x: x, y: end.y }, end]);
                const shorter = candidates.find(points => segmentsOf(points).every(segment => !hitsService(route, segment.a, segment.b) && !alongOther(route, segment.a, segment.b)));
                if (shorter) {
                    route.points = shorter.map(point => ({ ...point }));
                }
            });

            const portUse = new Map();
            const portY = new Map();
            const runs = [];
            routes.forEach(route => {
                const points = route.points;
                [route.layoutEdge.sources[0], route.layoutEdge.targets[0]].forEach(port => portUse.set(port, (portUse.get(port) ?? 0) + 1));
                portY.set(route.layoutEdge.sources[0], points[0].y);
                portY.set(route.layoutEdge.targets[0], points[points.length - 1].y);
                points.slice(1).forEach((point, index) => {
                    if (same(points[index].y, point.y)) {
                        runs.push({ id: route.layoutEdge.id, y: point.y, from: Math.min(points[index].x, point.x), to: Math.max(points[index].x, point.x) });
                    }
                });
            });
            const fits = (port, y) => {
                const nodeId = port.split('>')[0];
                const box = placed.get(nodeId);
                const clash = [...portY].some(([other, otherY]) => other !== port && other.split('>')[0] === nodeId && Math.abs(otherY - y) < 4);
                return portUse.get(port) === 1 && box !== undefined && !clash && y > box.y + 3 && y < box.y + box.height - 3;
            };
            const free = (edgeId, y, a, b) => !runs.some(run => run.id !== edgeId && Math.abs(run.y - y) < 4 && Math.min(run.to, Math.max(a, b)) > Math.max(run.from, Math.min(a, b)));
            const level = (points, layoutEdge) => {
                if (points.length < 3) {
                    return points;
                }
                const [start, next, turn] = points;
                if (same(start.y, next.y) && same(next.x, turn.x) && fits(layoutEdge.sources[0], turn.y) && free(layoutEdge.id, turn.y, start.x, next.x)) {
                    start.y = turn.y;
                    next.y = turn.y;
                }
                const [end, last, bend] = [points[points.length - 1], points[points.length - 2], points[points.length - 3]];
                if (same(end.y, last.y) && same(last.x, bend.x) && fits(layoutEdge.targets[0], bend.y) && free(layoutEdge.id, bend.y, end.x, last.x)) {
                    end.y = bend.y;
                    last.y = bend.y;
                }
                return points;
            };
            routes.forEach(route => {
                const edge = edges.find(item => item.id === route.layoutEdge.id);
                drawServiceLink(edge, level(route.points, route.layoutEdge), layers, reversed.has(edge.id));
            });
            bounds.width = layout.width;
            bounds.height = layout.height;
            top = layout.height + hostGap * 2;
        }

        // Hosts with nothing linked stack into piles no taller than the tallest of them, keeping name order, so small hosts sit on top of each other beside the big ones.
        const measured = hosts.filter(entry => !entry.linked).map(entry => {
            const columns = columnsOf(entry.items);
            const size = sizeOfColumns(columns);
            const innerWidth = Math.max(size.width, textWidth(entry.host.label, true) * 14 / 12 + groupPadding);
            return { host: entry.host, columns: columns, width: innerWidth + groupPadding * 2, height: titleHeight + size.height + groupPadding };
        });
        if (!measured.length) {
            return true;
        }
        const tallest = Math.max(...measured.map(item => item.height));
        const piles = [];
        measured.forEach(item => {
            const pile = piles[piles.length - 1];
            if (pile && pile.height + hostGap + item.height <= tallest) {
                pile.items.push(item);
                pile.height += hostGap + item.height;
                pile.width = Math.max(pile.width, item.width);
            } else {
                piles.push({ items: [item], height: item.height, width: item.width });
            }
        });

        // Piles wrap into rows roughly the shape of the map area, below anything ELK laid out, so it fills the screen rather than running off to one side.
        const box = container.getBoundingClientRect();
        const area = piles.reduce((sum, pile) => sum + (pile.width + hostGap) * (pile.height + hostGap), 0);
        const rowWidth = Math.max(bounds.width, ...piles.map(pile => pile.width), Math.sqrt(area * box.width / Math.max(box.height, 1)));
        let left = 0;
        let rowHeight = 0;
        piles.forEach(pile => {
            if (left > 0 && left + pile.width > rowWidth) {
                left = 0;
                top += rowHeight + hostGap;
                rowHeight = 0;
            }
            let y = top;
            pile.items.forEach(item => {
                drawFrame(item.host.label, left, y, pile.width, item.height, layers.boxes);
                drawColumns(item.columns, left + groupPadding, y + titleHeight);
                y += item.height + hostGap;
            });
            bounds.width = Math.max(bounds.width, left + pile.width);
            bounds.height = Math.max(bounds.height, top + pile.height);
            rowHeight = Math.max(rowHeight, pile.height);
            left += pile.width + hostGap;
        });
        return true;
    };

    // A link between services, with an arrow pointing at the service being used. A line laid out turned round has its points running the other way, so its arrow goes on its first point.
    const drawServiceLink = (edge, points, layers, reversed) => {
        const clean = tidy(points);
        if (clean.length < 2) {
            return;
        }
        const d = roundedPath(clean);
        const group = create('g', { class: `map-edge service-link link-${edge.kind.toLowerCase()}`, 'data-edge': edge.id }, layers.edges);
        create('path', { d: d, class: 'map-edge-hit' }, group);
        traced(create('path', { d: d, class: 'map-edge-line', [reversed ? 'marker-start' : 'marker-end']: `url(#service-arrow-${edge.kind.toLowerCase()})` }, group), clean);
        group.addEventListener('click', event => {
            event.stopPropagation();
            showServiceLink(edge.id);
            focusEdges([edge]);
        });
    };

    // The key only lists what the current view can show. Port colours count too where ports are drawn, which isn't on the Floor Plan's name-only chips.
    const legend = document.getElementById('legend');
    const updateKey = mode => {
        if (!legend) {
            return;
        }
        const shown = new Set();
        const lines = [...graph.edges, ...(graph.zigbeeArcs ?? [])];
        // The coordinator's USB cable is drawn grey but isn't a cable that's down, so it isn't counted.
        lines.filter(edge => edge.id !== 'zl-usb').forEach(edge => shown.add(edge.route ? 'route' : edge.id.startsWith('sl') ? `link-${edge.kind.toLowerCase()}` : edge.zigbee ? 'zigbee' : edge.wireless ? 'wifi' : edge.style));
        if (lines.some(edge => edge.poE || edge.injector)) {
            shown.add('poe');
        }
        // The Firewall view's lines: allowed, allowed one way only, and blocked.
        graph.edges.filter(edge => edge.rule).forEach(edge => shown.add(edge.rule.action !== 'Allow' ? 'fw-block' : !edge.rule.return ? 'fw-one-way' : graph.boxes.some(box => box.id === edge.target) ? 'fw-zone' : 'fw-allow'));
        if (mode !== 'floorplan') {
            graph.nodes.forEach(node => node.ports.forEach(port => shown.add(port.style)));
        }
        graph.nodes.forEach(node => {
            const zigbeeOnly = zigbeeById.has(node.id) && !rawById.has(node.id);
            shown.add(node.hue ? 'hue' : ['gateway', 'switch', 'accesspoint'].includes(node.kind) ? 'unifi' : node.kind === 'client' ? zigbeeOnly ? 'end-device' : 'client' : node.kind);
        });
        // The All view's tunnel lines, and the globe on public services wherever service chips are drawn.
        if (graph.tunnelLinks?.length) {
            shown.add('route');
        }
        if ((graph.dependencies || graph.hosts || mode === 'cloudflare') && publicServices.size) {
            shown.add('public');
        }
        // The All view's services boxes and dependency lines.
        if (graph.dependencies) {
            services.forEach(host => shownServices(host).services.forEach(service => shown.add(serviceNode(host, service).kind)));
            if (graph.dependencies.length) {
                shown.add('dependency');
            }
        }
        legend.querySelectorAll('[data-key]').forEach(item => item.hidden = !shown.has(item.dataset.key));
        legend.querySelectorAll('ul').forEach(list => list.hidden = !list.querySelector('[data-key]:not([hidden])'));
    };

    // Where two lines cross without joining, the one underneath gets a short gap either side of the other, so it reads as passing under it instead of meeting it.
    // Arcs always go underneath. Of two other lines, the one running up and down at the crossing goes under the one running across.
    // Each line remembers the corners it was drawn through, or points along its curve, so this works the same for every view, waves and zigzags included,
    // and for lines inside scaled rooms, without measuring the drawn shapes.
    let gapCount = 0;
    const cutGaps = (svg, viewport) => {
        const toMap = viewport.getCTM()?.inverse();
        if (!toMap) {
            return;
        }
        const placements = new Map();
        const widths = new Map();
        const lines = [...svg.querySelectorAll('.map-edge-line, .map-trunk-line')].map((path, order) => {
            // Lines that only show while something is selected, like dependencies, are left out altogether, neither gapped nor gapping anything.
            if (!(path.traced?.length > 1) || path.closest('.map-hover-arc')) {
                return null;
            }
            // A line's own group can be hidden, like a Zigbee arc waiting for hover, so its position comes from the first group above it that has none of its own.
            let holder = path.parentNode;
            while (holder.classList.contains('map-edge') || holder.classList.contains('map-trunk')) {
                holder = holder.parentNode;
            }
            if (!placements.has(holder)) {
                const placement = holder.getCTM();
                placements.set(holder, placement ? toMap.multiply(placement) : null);
            }
            const toView = placements.get(holder);
            if (!toView) {
                return null;
            }
            const look = `${path.parentNode.getAttribute('class')}|${path.getAttribute('class')}|${path.getAttribute('style') ?? ''}`;
            if (!widths.has(look)) {
                widths.set(look, parseFloat(getComputedStyle(path).strokeWidth) || 2);
            }
            const scale = Math.hypot(toView.a, toView.b);
            const points = path.traced.map(point => new DOMPoint(point.x, point.y).matrixTransform(toView));
            return { path: path, order: order, owner: path.closest('.map-edge, .map-trunk'), arc: path.classList.contains('map-trunk-line'), points: points, ends: [points[0], points[points.length - 1]], scale: scale, width: widths.get(look) * scale, toView: toView, gaps: [] };
        }).filter(line => line);

        // Every straight piece goes into a grid so only pieces near each other are compared.
        const cell = 40;
        const grid = new Map();
        const pieces = lines.flatMap(line => line.points.slice(1).map((point, index) => ({ line: line, a: line.points[index], b: point })));
        pieces.forEach((piece, number) => {
            piece.number = number;
            for (let x = Math.floor(Math.min(piece.a.x, piece.b.x) / cell); x <= Math.floor(Math.max(piece.a.x, piece.b.x) / cell); x++) {
                for (let y = Math.floor(Math.min(piece.a.y, piece.b.y) / cell); y <= Math.floor(Math.max(piece.a.y, piece.b.y) / cell); y++) {
                    const key = `${x},${y}`;
                    if (!grid.has(key)) {
                        grid.set(key, []);
                    }
                    grid.get(key).push(piece);
                }
            }
        });
        const side = (point, a, b) => ((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        // A real crossing has each piece clearly on both sides of the other, which rules out lines that only touch, share a track, or meet at a corner or an end.
        const crossing = (piece, other) => {
            const sides = [side(piece.a, other.a, other.b), side(piece.b, other.a, other.b), side(other.a, piece.a, piece.b), side(other.b, piece.a, piece.b)];
            if (sides[0] * sides[1] >= 0 || sides[2] * sides[3] >= 0) {
                return null;
            }
            if (!piece.line.arc && !other.line.arc && Math.min(...sides.map(Math.abs)) < 0.5) {
                return null;
            }
            const along = sides[0] / (sides[0] - sides[1]);
            const point = { x: piece.a.x + (piece.b.x - piece.a.x) * along, y: piece.a.y + (piece.b.y - piece.a.y) * along };
            return [piece.line, other.line].some(line => line.ends.some(end => Math.hypot(end.x - point.x, end.y - point.y) < 6)) ? null : point;
        };
        const upright = piece => Math.abs(piece.b.y - piece.a.y) / (Math.hypot(piece.b.x - piece.a.x, piece.b.y - piece.a.y) || 1);
        const checked = new Set();
        grid.forEach(here => here.forEach((piece, index) => here.slice(index + 1).forEach(other => {
            if (piece.line === other.line || piece.line.owner === other.line.owner) {
                return;
            }
            const key = Math.min(piece.number, other.number) * pieces.length + Math.max(piece.number, other.number);
            if (checked.has(key)) {
                return;
            }
            checked.add(key);
            const point = crossing(piece, other);
            if (!point) {
                return;
            }
            let [under, over] = piece.line.order < other.line.order ? [piece, other] : [other, piece];
            if (piece.line.arc !== other.line.arc) {
                [under, over] = piece.line.arc ? [piece, other] : [other, piece];
            } else if (!piece.line.arc && Math.abs(upright(piece) - upright(other)) > 0.2) {
                [under, over] = upright(piece) > upright(other) ? [piece, other] : [other, piece];
            }
            if (!under.line.gaps.some(gap => Math.hypot(gap.x - point.x, gap.y - point.y) < 6)) {
                under.line.gaps.push({ ...point, radius: over.line.width / 2 + 3 });
            }
        })));

        // Each line with gaps is clipped to a box just round it with a small round hole at each crossing. A clip is plain geometry,
        // so panning and zooming stay quick, where a mask would be redrawn as an image every frame.
        const defs = create('defs', {}, svg);
        lines.filter(line => line.gaps.length).forEach(line => {
            const id = `map-gap-${++gapCount}`;
            const fromView = line.toView.inverse();
            const pad = 20 / line.scale;
            const xs = line.path.traced.map(point => point.x);
            const ys = line.path.traced.map(point => point.y);
            const [left, top, right, bottom] = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
            const holes = line.gaps.map(gap => {
                const point = new DOMPoint(gap.x, gap.y).matrixTransform(fromView);
                const radius = gap.radius / line.scale;
                return ` M ${point.x - radius} ${point.y} a ${radius} ${radius} 0 1 0 ${radius * 2} 0 a ${radius} ${radius} 0 1 0 ${-radius * 2} 0 Z`;
            }).join('');
            const clip = create('clipPath', { id: id, clipPathUnits: 'userSpaceOnUse' }, defs);
            create('path', { d: `M ${left} ${top} H ${right} V ${bottom} H ${left} Z${holes}`, 'clip-rule': 'evenodd' }, clip);
            line.path.setAttribute('clip-path', `url(#${id})`);
        });
    };

    // A message in place of the map sits in the top right corner, clear of the dropdown on the left.
    const showMessage = text => {
        const message = document.createElement('div');
        message.className = 'map-message';
        message.textContent = text;
        container.replaceChildren(message);
        currentSvg = null;
    };

    let renderId = 0;
    // Each view is drawn once per visit to the page and kept, keyed by the view and the choice in its picker.
    const drawnViews = new Map();
    const viewKey = mode => `${mode}|${mode === 'network' ? vlanSelect.value : mode === 'zigbee' ? zigbeeSelect.value : mode === 'services' ? servicesSelect.value : ''}`;
    const render = async mode => {
        const id = ++renderId;
        if ((mode === 'zigbee' || mode === 'all' || mode === 'floorplan') && !zigbee) {
            try {
                zigbee = await (await fetch(container.dataset.zigbeeUrl)).json();
            } catch (error) {
                // Without Home Assistant the All view still works, just without the Zigbee devices.
                zigbee = { nodes: [], edges: [] };
            }
            zigbee.nodes.forEach(node => zigbeeById.set(node.id, node));
            if (id !== renderId) {
                return;
            }
        }
        if (mode === 'firewall' && !firewall) {
            await loadFirewall();
            if (id !== renderId) {
                return;
            }
        }
        if ((mode === 'services' || mode === 'all' || mode === 'cloudflare') && !services) {
            await loadServices();
            if (id !== renderId) {
                return;
            }
        }
        useView(mode === 'firewall' ? firewallView() : mode === 'cloudflare' ? cloudflareView() : mode === 'services' ? servicesView() : mode === 'network' ? (vlanSelect.value ? vlanView(vlanSelect.value) : raw) : mode === 'zigbee' ? zigbeeView() : mode === 'all' ? withServices(withZigbee()) : withZigbee(false));
        tabs.querySelectorAll('button').forEach(button => button.classList.toggle('active', button.dataset.view === mode));
        updateKey(mode);
        vlanSelect.hidden = mode !== 'network' || !raw.networks.length;
        zigbeeSelect.hidden = mode !== 'zigbee';
        servicesSelect.hidden = mode !== 'services';
        details.textContent = defaultDetails;
        if (mode === 'firewall' && !firewall.zones.length) {
            showMessage('No firewall zones yet. They come from UniFi\'s Integration API, using the same API key as the device sync.');
            return;
        }
        if (mode === 'cloudflare' && !graph.nodes.length) {
            showMessage('No tunnels yet. They come from Cloudflare once its account ID and API token are set.');
            return;
        }
        if (mode === 'services' && !graph.nodes.length) {
            showMessage(services.some(host => host.services.length) ? 'No services in this category yet.' : 'No services yet. Hosts report them to /api/services/{host}/systemd.');
            return;
        }
        if ((mode === 'network' || mode === 'zigbee') && !graph.nodes.length) {
            showMessage(mode === 'zigbee' ? zigbeeSelect.value === 'hue' ? 'No Hue devices yet. They come from the Hue Bridge once its app key is set.' : 'No Zigbee devices yet. They come from Home Assistant once its URL and token are set.' : 'Nothing found on this network.');
            return;
        }
        if (mode === 'floorplan' && !graph.floors.length) {
            showMessage('No floors yet. Add floors and rooms on the Floor Plan page.');
            return;
        }
        // A view already drawn is put back as it was, fitted to the window again, rather than laid out again.
        const key = viewKey(mode);
        const drawn = drawnViews.get(key);
        if (drawn) {
            container.replaceChildren(drawn.svg);
            currentSvg = drawn.svg;
            reveal = drawn.reveal;
            clearFocus();
            drawn.fit();
            return;
        }
        const svg = create('svg', { class: 'map-svg' });
        const viewport = create('g', {}, svg);
        const layers = { boxes: create('g', {}, viewport), trunks: create('g', {}, viewport), edges: create('g', {}, viewport), nodes: create('g', {}, viewport), labels: create('g', { class: 'map-labels' }, viewport) };
        labelLayer = layers.labels;
        const bounds = { width: 0, height: 0 };

        if (mode === 'firewall') {
            if (!await drawFirewall(layers, bounds)) {
                return;
            }
        } else if (mode === 'cloudflare') {
            if (!await drawCloudflare(layers, bounds, id)) {
                return;
            }
        } else if (mode === 'services') {
            if (!await drawServices(layers, bounds, id)) {
                return;
            }
        } else if (mode === 'network' || !graph.floors.length) {
            // The network on its own, laid out and routed by ELK.
            const result = await layoutGroup({ nodes: graph.nodes, edges: graph.edges });
            if (id !== renderId) {
                return;
            }
            drawGroup(result, layers, false);
            bounds.width = result.width;
            bounds.height = result.height;
        } else if (mode === 'all' || mode === 'zigbee') {
            // The network grouped into floors and rooms.
            const layout = await layoutNested(mode === 'all');
            if (id !== renderId) {
                return;
            }
            const size = drawNested(layout, layers);
            bounds.width = size.width;
            bounds.height = size.height;
        } else if (!await drawFloorPlan(layers, bounds, id)) {
            return;
        }
        currentSvg = svg;

        // Pan and zoom.
        // Moves are drawn once per frame, however many wheel and pointer events arrive in between.
        const view = { scale: 1, x: 0, y: 0 };
        let frame = 0;
        const apply = () => {
            if (!frame) {
                frame = requestAnimationFrame(() => {
                    frame = 0;
                    viewport.setAttribute('transform', `translate(${view.x}, ${view.y}) scale(${view.scale})`);
                });
            }
        };
        const fit = () => {
            const box = container.getBoundingClientRect();
            // Leave room at the top for the picker when one is showing.
            const reserved = vlanSelect.hidden && zigbeeSelect.hidden && servicesSelect.hidden ? 0 : 44;
            view.scale = Math.min(box.width / (bounds.width + 40), (box.height - reserved) / (bounds.height + 40), 1.5);
            view.x = (box.width - bounds.width * view.scale) / 2;
            view.y = 20 + reserved;
            apply();
        };
        container.replaceChildren(svg);
        cutGaps(svg, viewport);
        fit();

        // Moves something into the middle of the map, unless it's already in view.
        reveal = target => {
            const box = target.getBBox();
            const centre = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(viewport.getCTM().inverse().multiply(target.getCTM()));
            const area = container.getBoundingClientRect();
            const onScreen = { x: view.x + centre.x * view.scale, y: view.y + centre.y * view.scale };
            if (onScreen.x > 40 && onScreen.x < area.width - 40 && onScreen.y > 40 && onScreen.y < area.height - 40) {
                return;
            }
            view.x = area.width / 2 - centre.x * view.scale;
            view.y = area.height / 2 - centre.y * view.scale;
            apply();
        };

        svg.addEventListener('wheel', event => {
            event.preventDefault();
            const box = svg.getBoundingClientRect();
            const mouseX = event.clientX - box.left;
            const mouseY = event.clientY - box.top;
            const scale = Math.min(4, Math.max(0.2, view.scale * (event.deltaY < 0 ? 1.1 : 1 / 1.1)));
            view.x = mouseX - (mouseX - view.x) * (scale / view.scale);
            view.y = mouseY - (mouseY - view.y) * (scale / view.scale);
            view.scale = scale;
            apply();
        }, { passive: false });

        let drag = null;
        svg.addEventListener('pointerdown', event => {
            if (event.target.closest('.map-node, .map-edge, .map-trunk')) {
                return;
            }
            drag = { x: event.clientX, y: event.clientY, viewX: view.x, viewY: view.y, moved: false };
            svg.setPointerCapture(event.pointerId);
        });
        svg.addEventListener('pointermove', event => {
            if (drag) {
                drag.moved = drag.moved || Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) > 4;
                view.x = drag.viewX + event.clientX - drag.x;
                view.y = drag.viewY + event.clientY - drag.y;
                apply();
            }
        });
        svg.addEventListener('pointerup', () => {
            // A click on empty space, rather than a drag, clears the highlight.
            if (drag && !drag.moved) {
                clearFocus();
                details.textContent = defaultDetails;
            }
            drag = null;
        });
        svg.addEventListener('dblclick', fit);
        drawnViews.set(key, { svg: svg, reveal: reveal, fit: fit });
    };

    // Following something from the details pane. The map stays on the current view when it shows the item, otherwise it switches to the item's own view,
    // clearing that view's picker if the item is filtered out. Either way the details stay on the item, which is highlighted and moved into view.
    // All is only ever switched from, never to.
    let reveal = null;
    const pickers = { network: [vlanSelect, 'holamap.vlan'], zigbee: [zigbeeSelect, 'holamap.zigbee'], services: [servicesSelect, 'holamap.services'] };
    const remember = (key, value) => {
        try {
            localStorage.setItem(key, value);
        } catch (error) {
            // Storage is only a convenience for remembering choices.
        }
    };
    const follow = async (home, type, id, show, focus) => {
        if (rackDialog.open) {
            rackDialog.close();
        }
        const find = () => currentSvg?.querySelector(`[data-${type}="${CSS.escape(id)}"]`) ?? null;
        if (!find()) {
            mode = home;
            remember('holamap.view', mode);
            await render(mode);
            const [picker, key] = pickers[home] ?? [];
            if (!find() && picker?.value) {
                picker.value = '';
                remember(key, '');
                await render(mode);
            }
        }
        show();
        focus();
        const target = find();
        if (target && reveal) {
            reveal(target);
        }
    };

    const modes = ['all', 'floorplan', 'network', 'zigbee', 'services', 'cloudflare', 'firewall'];
    let stored = null;
    try {
        stored = localStorage.getItem('holamap.view');
    } catch (error) {
        stored = null;
    }
    let mode = stored === 'unifi' ? 'network' : modes.includes(stored) ? stored : 'all';
    tabs.addEventListener('click', event => {
        const button = event.target.closest('button[data-view]');
        if (!button) {
            return;
        }
        mode = button.dataset.view;
        try {
            localStorage.setItem('holamap.view', mode);
        } catch (error) {
            // Storage is only a convenience for remembering the view.
        }
        render(mode);
    });
    vlanSelect.addEventListener('change', () => {
        try {
            localStorage.setItem('holamap.vlan', vlanSelect.value);
        } catch (error) {
            // Storage is only a convenience for remembering the network.
        }
        render('network');
    });
    zigbeeSelect.addEventListener('change', () => {
        try {
            localStorage.setItem('holamap.zigbee', zigbeeSelect.value);
        } catch (error) {
            // Storage is only a convenience for remembering the choice.
        }
        render('zigbee');
    });
    servicesSelect.addEventListener('change', () => {
        try {
            localStorage.setItem('holamap.services', servicesSelect.value);
        } catch (error) {
            // Storage is only a convenience for remembering the category.
        }
        render('services');
    });
    // A link like /?device=d12, from the Schedule page say, opens the map on that device as if it had been picked from the details pane.
    const linked = new URLSearchParams(location.search).get('device');
    if (linked && (rawById.has(linked) || raw.racks.some(rack => rack.id === linked))) {
        await follow(linked.startsWith('k') ? 'floorplan' : 'network', 'node', linked, () => showDevice(linked), () => focusNode(linked));
    } else {
        await render(mode);
    }
})();
