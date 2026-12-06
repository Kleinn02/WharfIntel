# app/pathfinder.py
import math
import heapq

WAYPOINTS = {
    # --- DAVAO & COASTAL ---
    "Panabo North Facility": (7.300, 125.650),
    "Central Cold Storage": (7.285, 125.660),
    "Export Processing Zone": (7.290, 125.711), 
    
    # 🔥 HIDDEN (Bypassed but not deleted)
    # "Road_Curve_1": (7.290, 125.658),
    "Road_Curve_2": (7.3055359841221605, 125.69270217888001),
    
    "DAVAO_PORT": (7.280809050622457, 125.78117904446286), 
    "WP_DAVAO_GULF_NORTH": (7.1564, 125.8261),
    "WP_DAVAO_GULF_SOUTH": (6.2639, 126.0582),
    "WP_SARANGANI": (5.480051708517015, 125.4203985794814), 
    
    # ⬛ THE BLACK LINE (Fastest Original Route)
    "WP_SULU_SEA_MAIN": (6.816, 122.071),
    "WP_SOUTH_CHINA_SEA_MAIN": (7.729, 115.622),

    # ⬜ THE WHITE LINE (Storm Backup Re-Route)
    "WP_CELEBES_SEA": (4.420, 119.748),
    "WP_SULU_SEA_SOUTH": (6.504, 119.339),
    "WP_SOUTH_CHINA_SEA_SOUTH": (7.264, 116.020),

    # 🟢 BRUNEI ROUTE
    "WP_BRUNEI_ROUTE_1": (5.283661220144332, 126.1749069606685),
    "WP_BRUNEI_ROUTE_2": (4.2505317267316345, 119.80174575667584),
    "WP_BRUNEI_ROUTE_3": (6.629528837053354, 119.4416184968612),
    "WP_BRUNEI_ROUTE_4": (7.257834136813624, 115.774868215112),

    # 🟢 THAILAND ROUTE
    "WP_THAILAND_ROUTE_1": (8.093718850944276, 104.5264903924251),
    "WP_THAILAND_ROUTE_2": (12.50935953658425, 100.44947697133357),

    # 🟢 JAKARTA ROUTE
    "WP_JAKARTA_ROUTE_1": (-0.07855881833110262, 118.43186797125963),
    "WP_JAKARTA_ROUTE_2": (-4.541806212623987, 116.31275401177173),

    # 🔥 DILI (TIMOR-LESTE) ROUTE (Untouched)
    "WP_DILI_ROUTE_1": (-2.4923567335826613, 126.78092398224993),
    "WP_DILI_ROUTE_2": (-3.0490864327791574, 125.38746524180281),

    # 🔥 MYANMAR (YANGON) ROUTE
    "WP_MYANMAR_ROUTE_1": (1.3062754616579304, 104.38764865598483),
    "WP_MYANMAR_ROUTE_2": (1.108672199810458, 103.55400779362982),
    "WP_MYANMAR_ROUTE_3": (6.981932008437812, 97.31916966730466),

    # --- PARALLEL SHELTERED BYPASS NODES (ANTI-BACKTRACKING LATERAL LANES) ---
    "WP_CELEBES_EAST": (4.350, 124.800),        # Sarangani / North Celebes parallel offshore bypass
    "WP_NATUNA_WEST": (3.100, 106.200),         # Anambas / Western South China Sea lane
    "WP_NATUNA_SHELTER": (0.850, 107.200),      # Karimata / Southern Natuna sheltered lane
    "WP_MAKASSAR_WEST": (-0.800, 117.650),      # Borneo shelf parallel lane (Makassar)
    "WP_MAKASSAR_EAST": (-1.250, 118.950),      # Sulawesi offshore parallel lane (Makassar)
    "WP_JAVA_SEA_NORTH": (-4.150, 112.400),     # Southern Borneo coastal lane (Java Sea)
    "WP_JAVA_SEA_SOUTH": (-5.350, 113.850),     # Kangean / Offshore Java Sea lane

    # --- OTHER GLOBAL NODES ---
    "WP_PHILIPPINE_SEA": (10.5, 127.5),
    "WP_NATUNA_SEA": (2.8498240889332624, 108.358125922074),       
    "WP_MAKASSAR_STRAIT": (-1.0, 118.5), 
    "WP_JAVA_SEA": (-4.5, 113.0),        
    "WP_MALACCA": (3.0, 101.0),

    # --- DESTINATIONS (LOCAL, NATIONAL & 11-NATION ASEAN NETWORK) ---
    "Panabo Wharf": (7.300, 125.650),
    "Davao City Port": (7.284, 125.681),
    "Cebu Port": (10.292, 123.901),
    "Batangas Terminal": (13.756, 121.058),
    "Singapore": (1.290, 103.850),
    "Bangkok, Thailand": (13.756, 100.501),
    "Manila, Philippines": (14.599, 120.984),
    "Jakarta, Indonesia": (-6.208, 106.845),
    "Ho Chi Minh, Vietnam": (10.823, 106.629),
    "Yangon, Myanmar": (16.840, 96.145),
    "Muara, Brunei": (5.027, 115.064),
    "Dili, Timor-Leste": (-8.558, 125.573),
    "Port Klang, Malaysia": (2.999, 101.392),
    "Sihanoukville, Cambodia": (10.640, 103.520),
    "Vientiane, Laos": (17.975, 102.633),

    # --- REGIONAL EMERGENCY SAFE HARBORS (SHELTERED REFUGE PORTS) ---
    "General Santos (Makar Wharf)": (6.090, 125.160),
    "Zamboanga Port": (6.904, 122.076),
    "Puerto Princesa Port": (9.744, 118.732),
    "Balikpapan Port": (-1.267, 116.814),
    "Makassar Port": (-5.114, 119.406),
    "Surabaya Port": (-7.200, 112.734)
}

# Exposed open-ocean corridors incur higher dynamic weather penalties than archipelagic/sheltered corridors
EXPOSED_DEEP_SEA_NODES = {
    "WP_SULU_SEA_MAIN",
    "WP_SOUTH_CHINA_SEA_MAIN",
    "WP_PHILIPPINE_SEA",
    "WP_NATUNA_SEA"
}

SAFE_HAVEN_PORTS = [
    "General Santos (Makar Wharf)",
    "Zamboanga Port",
    "Puerto Princesa Port",
    "Balikpapan Port",
    "Makassar Port",
    "Surabaya Port",
    "Davao City Port",
    "Cebu Port",
    "Manila, Philippines",
    "Batangas Terminal",
    "Muara, Brunei",
    "Ho Chi Minh, Vietnam",
    "Singapore",
    "Port Klang, Malaysia",
    "Jakarta, Indonesia"
]

# 🟢 GRAPH 1: MULTI-CORRIDOR MARITIME NETWORK (Competing Branches for Cost-Weighted A*)
GRAPH = {
    "Panabo North Facility": ["Road_Curve_2"],
    "Central Cold Storage": ["Road_Curve_2"],
    "Road_Curve_2": ["Export Processing Zone"],
    "Export Processing Zone": ["DAVAO_PORT"],

    # Branch 1: Gulf-to-Sarangani vs. Eastern Philippine Sea
    "DAVAO_PORT": ["WP_DAVAO_GULF_NORTH", "WP_PHILIPPINE_SEA", "Panabo Wharf", "Davao City Port"],
    "WP_DAVAO_GULF_NORTH": ["WP_DAVAO_GULF_SOUTH"],
    "WP_DAVAO_GULF_SOUTH": ["WP_SARANGANI", "WP_BRUNEI_ROUTE_1"],
    "WP_PHILIPPINE_SEA": ["Manila, Philippines", "Cebu Port", "Batangas Terminal"],
    "Cebu Port": ["Manila, Philippines", "Batangas Terminal", "WP_SULU_SEA_MAIN"],
    "Batangas Terminal": ["Manila, Philippines", "WP_SOUTH_CHINA_SEA_MAIN"],
    "Manila, Philippines": ["WP_SOUTH_CHINA_SEA_MAIN"],

    # Branch 2: Direct Open-Ocean Sulu/SCS Corridor vs. Sheltered Celebes/Southern Bypass Corridor + Lateral Cross-Overs
    "WP_SARANGANI": ["WP_SULU_SEA_MAIN", "WP_CELEBES_SEA", "WP_CELEBES_EAST", "WP_JAKARTA_ROUTE_1"],
    "WP_CELEBES_EAST": ["WP_CELEBES_SEA", "WP_JAKARTA_ROUTE_1", "WP_BRUNEI_ROUTE_2"],
    "WP_CELEBES_SEA": ["WP_SULU_SEA_SOUTH", "WP_SULU_SEA_MAIN", "WP_CELEBES_EAST"],
    "WP_SULU_SEA_SOUTH": ["WP_SOUTH_CHINA_SEA_SOUTH", "WP_SOUTH_CHINA_SEA_MAIN", "Muara, Brunei", "WP_BRUNEI_ROUTE_3"],
    "WP_SOUTH_CHINA_SEA_SOUTH": [
        "Ho Chi Minh, Vietnam", "Sihanoukville, Cambodia", "WP_THAILAND_ROUTE_1",
        "Muara, Brunei", "WP_NATUNA_SEA", "WP_NATUNA_WEST", "WP_NATUNA_SHELTER"
    ],

    "WP_SULU_SEA_MAIN": ["WP_SOUTH_CHINA_SEA_MAIN", "WP_SULU_SEA_SOUTH", "Manila, Philippines", "Cebu Port"],
    "WP_SOUTH_CHINA_SEA_MAIN": [
        "Ho Chi Minh, Vietnam", "Sihanoukville, Cambodia", "WP_THAILAND_ROUTE_1",
        "Muara, Brunei", "WP_NATUNA_SEA", "WP_NATUNA_WEST", "WP_SOUTH_CHINA_SEA_SOUTH"
    ],

    # Brunei Sheltered Coastal Branch
    "WP_BRUNEI_ROUTE_1": ["WP_BRUNEI_ROUTE_2", "WP_CELEBES_EAST"],
    "WP_BRUNEI_ROUTE_2": ["WP_BRUNEI_ROUTE_3", "WP_CELEBES_SEA"],
    "WP_BRUNEI_ROUTE_3": ["WP_BRUNEI_ROUTE_4", "WP_SULU_SEA_SOUTH"],
    "WP_BRUNEI_ROUTE_4": ["Muara, Brunei", "WP_SOUTH_CHINA_SEA_SOUTH", "WP_NATUNA_SHELTER"],

    # Thailand, Cambodia & Laos Corridors
    "WP_THAILAND_ROUTE_1": ["WP_THAILAND_ROUTE_2", "Sihanoukville, Cambodia", "WP_NATUNA_WEST"],
    "WP_THAILAND_ROUTE_2": ["Bangkok, Thailand"],
    "Bangkok, Thailand": ["Vientiane, Laos"],

    # Jakarta & Dili (Dual-Lane Makassar Strait + Dual-Lane Java Sea)
    "WP_JAKARTA_ROUTE_1": ["WP_MAKASSAR_STRAIT", "WP_MAKASSAR_WEST", "WP_MAKASSAR_EAST", "WP_DILI_ROUTE_1"],
    "WP_MAKASSAR_STRAIT": ["WP_JAKARTA_ROUTE_2", "WP_MAKASSAR_WEST", "WP_MAKASSAR_EAST"],
    "WP_MAKASSAR_WEST": ["WP_JAKARTA_ROUTE_2", "WP_JAVA_SEA_NORTH", "WP_MAKASSAR_STRAIT"],
    "WP_MAKASSAR_EAST": ["WP_JAKARTA_ROUTE_2", "WP_JAVA_SEA_SOUTH", "WP_MAKASSAR_STRAIT"],
    "WP_JAKARTA_ROUTE_2": ["WP_JAVA_SEA", "WP_JAVA_SEA_NORTH", "WP_JAVA_SEA_SOUTH"],
    "WP_JAVA_SEA": ["Jakarta, Indonesia", "WP_JAVA_SEA_NORTH", "WP_JAVA_SEA_SOUTH"],
    "WP_JAVA_SEA_NORTH": ["Jakarta, Indonesia", "WP_JAVA_SEA"],
    "WP_JAVA_SEA_SOUTH": ["Jakarta, Indonesia", "WP_JAVA_SEA"],
    "WP_DILI_ROUTE_1": ["WP_DILI_ROUTE_2"],
    "WP_DILI_ROUTE_2": ["Dili, Timor-Leste"],

    # Myanmar, Malaysia & Singapore Corridors (Natuna Main + West Anambas + South Karimata Shelter)
    "WP_NATUNA_SEA": ["WP_MYANMAR_ROUTE_1", "Singapore", "WP_NATUNA_WEST", "WP_NATUNA_SHELTER"],
    "WP_NATUNA_WEST": ["WP_MYANMAR_ROUTE_1", "Singapore", "WP_NATUNA_SEA", "WP_THAILAND_ROUTE_1"],
    "WP_NATUNA_SHELTER": ["Singapore", "WP_NATUNA_SEA"],
    "WP_MYANMAR_ROUTE_1": ["WP_MYANMAR_ROUTE_2"],
    "WP_MYANMAR_ROUTE_2": ["WP_MALACCA"],
    "WP_MALACCA": ["Singapore", "Port Klang, Malaysia", "WP_MYANMAR_ROUTE_3"],
    "WP_MYANMAR_ROUTE_3": ["Yangon, Myanmar"]
}

# 🔴 GRAPH 2: REROUTE FAILOVER OPERATIONS (Forward Lateral Bypass Matrix — Zero Backtracking)
REROUTE_GRAPH = {
    "Panabo North Facility": ["Road_Curve_2"],
    "Central Cold Storage": ["Road_Curve_2"],
    "Road_Curve_2": ["Export Processing Zone"],
    "Export Processing Zone": ["DAVAO_PORT"],
    
    "DAVAO_PORT": ["WP_DAVAO_GULF_NORTH", "WP_PHILIPPINE_SEA"],
    "WP_DAVAO_GULF_NORTH": ["WP_DAVAO_GULF_SOUTH", "DAVAO_PORT"],
    "WP_DAVAO_GULF_SOUTH": ["WP_SARANGANI", "WP_CELEBES_EAST", "WP_DAVAO_GULF_NORTH", "WP_BRUNEI_ROUTE_1"], 
    
    "WP_PHILIPPINE_SEA": ["Manila, Philippines"],
    "Manila, Philippines": ["WP_SOUTH_CHINA_SEA_MAIN"], 

    # Sarangani & Celebes Junction with Parallel Offshore Bypass + Mindanao Refuge Harbors
    "WP_SARANGANI": ["General Santos (Makar Wharf)", "DAVAO_PORT", "WP_CELEBES_SEA", "WP_CELEBES_EAST", "WP_JAKARTA_ROUTE_1", "WP_SULU_SEA_MAIN", "WP_BRUNEI_ROUTE_1"],
    "General Santos (Makar Wharf)": ["WP_SARANGANI"],
    "WP_CELEBES_EAST": ["General Santos (Makar Wharf)", "WP_CELEBES_SEA", "WP_JAKARTA_ROUTE_1", "WP_BRUNEI_ROUTE_2", "WP_SARANGANI"],
    "WP_JAKARTA_ROUTE_1": ["WP_MAKASSAR_STRAIT", "WP_MAKASSAR_WEST", "WP_MAKASSAR_EAST", "WP_CELEBES_EAST", "WP_DILI_ROUTE_1"],
    
    # Upper Sulu & South China Sea Parallel Lanes + Zamboanga & Puerto Princesa Refuge Harbors
    "WP_SULU_SEA_MAIN": ["Zamboanga Port", "Puerto Princesa Port", "WP_SOUTH_CHINA_SEA_MAIN", "WP_SULU_SEA_SOUTH", "WP_SOUTH_CHINA_SEA_SOUTH", "Manila, Philippines"],
    "Zamboanga Port": ["WP_SULU_SEA_MAIN", "WP_SULU_SEA_SOUTH"],
    "Puerto Princesa Port": ["WP_SULU_SEA_MAIN", "WP_SOUTH_CHINA_SEA_MAIN"],
    "WP_SOUTH_CHINA_SEA_MAIN": [
        "Puerto Princesa Port", "Ho Chi Minh, Vietnam", "Sihanoukville, Cambodia", "WP_THAILAND_ROUTE_1",
        "Muara, Brunei", "WP_NATUNA_SEA", "WP_NATUNA_WEST", "WP_SOUTH_CHINA_SEA_SOUTH"
    ],

    "WP_CELEBES_SEA": ["Zamboanga Port", "WP_SULU_SEA_SOUTH", "WP_SULU_SEA_MAIN", "WP_CELEBES_EAST"],
    "WP_SULU_SEA_SOUTH": ["Zamboanga Port", "WP_SOUTH_CHINA_SEA_SOUTH", "WP_SOUTH_CHINA_SEA_MAIN", "Muara, Brunei", "WP_BRUNEI_ROUTE_3", "WP_CELEBES_SEA"],
    "WP_SOUTH_CHINA_SEA_SOUTH": [
        "Ho Chi Minh, Vietnam", "Sihanoukville, Cambodia", "WP_THAILAND_ROUTE_1",
        "Muara, Brunei", "WP_NATUNA_SEA", "WP_NATUNA_WEST", "WP_NATUNA_SHELTER", "WP_BRUNEI_ROUTE_4"
    ],

    "WP_BRUNEI_ROUTE_1": ["WP_BRUNEI_ROUTE_2", "WP_CELEBES_EAST"],
    "WP_BRUNEI_ROUTE_2": ["WP_BRUNEI_ROUTE_3", "WP_CELEBES_SEA"],
    "WP_BRUNEI_ROUTE_3": ["WP_BRUNEI_ROUTE_4", "WP_SULU_SEA_SOUTH"],
    "WP_BRUNEI_ROUTE_4": ["Muara, Brunei", "WP_SOUTH_CHINA_SEA_SOUTH", "WP_NATUNA_SHELTER"],

    "WP_THAILAND_ROUTE_1": ["WP_THAILAND_ROUTE_2", "Sihanoukville, Cambodia", "WP_NATUNA_WEST", "WP_SOUTH_CHINA_SEA_MAIN", "WP_SOUTH_CHINA_SEA_SOUTH"],
    "WP_THAILAND_ROUTE_2": ["Bangkok, Thailand", "WP_THAILAND_ROUTE_1"],
    "Bangkok, Thailand": ["Vientiane, Laos", "WP_THAILAND_ROUTE_2"],
    "Sihanoukville, Cambodia": ["WP_THAILAND_ROUTE_1", "WP_SOUTH_CHINA_SEA_MAIN", "WP_SOUTH_CHINA_SEA_SOUTH"],
    "Vientiane, Laos": ["Bangkok, Thailand"],

    # Makassar Strait & Java Sea Dual Parallel Lanes + Borneo/Sulawesi/Java Refuge Harbors
    "WP_MAKASSAR_STRAIT": ["Balikpapan Port", "WP_JAKARTA_ROUTE_2", "WP_MAKASSAR_WEST", "WP_MAKASSAR_EAST"],
    "WP_MAKASSAR_WEST": ["Balikpapan Port", "WP_JAKARTA_ROUTE_2", "WP_JAVA_SEA_NORTH", "WP_MAKASSAR_STRAIT", "WP_MAKASSAR_EAST"],
    "WP_MAKASSAR_EAST": ["Makassar Port", "WP_JAKARTA_ROUTE_2", "WP_JAVA_SEA_SOUTH", "WP_MAKASSAR_STRAIT", "WP_MAKASSAR_WEST"],
    "Balikpapan Port": ["WP_MAKASSAR_WEST", "WP_MAKASSAR_STRAIT"],
    "Makassar Port": ["WP_MAKASSAR_EAST", "WP_JAKARTA_ROUTE_2"],
    "WP_JAKARTA_ROUTE_2": ["Makassar Port", "Surabaya Port", "WP_JAVA_SEA", "WP_JAVA_SEA_NORTH", "WP_JAVA_SEA_SOUTH"],
    "WP_JAVA_SEA": ["Surabaya Port", "Jakarta, Indonesia", "WP_JAVA_SEA_NORTH", "WP_JAVA_SEA_SOUTH"],
    "WP_JAVA_SEA_NORTH": ["Surabaya Port", "Jakarta, Indonesia", "WP_JAVA_SEA", "WP_JAVA_SEA_SOUTH"],
    "WP_JAVA_SEA_SOUTH": ["Surabaya Port", "Jakarta, Indonesia", "WP_JAVA_SEA", "WP_JAVA_SEA_NORTH"],
    "Surabaya Port": ["WP_JAVA_SEA", "WP_JAVA_SEA_SOUTH", "WP_JAKARTA_ROUTE_2"],

    "WP_DILI_ROUTE_1": ["WP_DILI_ROUTE_2", "WP_JAKARTA_ROUTE_1"],
    "WP_DILI_ROUTE_2": ["Dili, Timor-Leste", "WP_DILI_ROUTE_1"],

    # Natuna Sea, Malacca Strait & Singapore Parallel Bypass Lanes
    "WP_NATUNA_SEA": ["WP_MYANMAR_ROUTE_1", "Singapore", "WP_NATUNA_WEST", "WP_NATUNA_SHELTER"],
    "WP_NATUNA_WEST": ["WP_MYANMAR_ROUTE_1", "Singapore", "WP_NATUNA_SEA", "WP_THAILAND_ROUTE_1"],
    "WP_NATUNA_SHELTER": ["Singapore", "WP_NATUNA_SEA"],
    "WP_MYANMAR_ROUTE_1": ["WP_MYANMAR_ROUTE_2", "WP_NATUNA_SEA", "WP_NATUNA_WEST"],
    "WP_MYANMAR_ROUTE_2": ["WP_MALACCA", "WP_MYANMAR_ROUTE_1"],
    "WP_MALACCA": ["Singapore", "Port Klang, Malaysia", "WP_MYANMAR_ROUTE_3", "WP_MYANMAR_ROUTE_2"],
    "Port Klang, Malaysia": ["WP_MALACCA"],
    "WP_MYANMAR_ROUTE_3": ["Yangon, Myanmar", "WP_MALACCA"]
}

def haversine(coord1, coord2):
    """Spherical Haversine distance in Nautical Miles (NM)."""
    lat1, lon1 = math.radians(coord1[0]), math.radians(coord1[1])
    lat2, lon2 = math.radians(coord2[0]), math.radians(coord2[1])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = math.sin(dlat / 2.0) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return 3440.065 * c


def compute_path_distance_nm(coords):
    if not coords or len(coords) < 2:
        return 0.0
    return round(sum(haversine(coords[i], coords[i + 1]) for i in range(len(coords) - 1)), 2)


def find_nearest_waypoint_node(coord, candidate_nodes=None, target_coord=None, exclude_nodes=None):
    """
    Finds the nearest navigable graph node to [lat, lng], enforcing graph-distance
    monotonicity toward target_coord so re-routing never selects a node behind the ship.
    """
    nodes = candidate_nodes if candidate_nodes is not None else list(WAYPOINTS.keys())
    excluded = set(exclude_nodes or [])
    current_goal_dist = haversine(coord, target_coord) if target_coord is not None else None

    best_node = None
    best_dist = float("inf")
    for name in nodes:
        if name not in WAYPOINTS or name in excluded:
            continue
        if current_goal_dist is not None:
            node_goal_dist = haversine(WAYPOINTS[name], target_coord)
            # Allow up to +75 NM lateral/coastal curve clearance, forbid rearward backtracking
            if node_goal_dist > current_goal_dist + 75.0:
                continue
        d = haversine(coord, WAYPOINTS[name])
        if d < best_dist:
            best_dist = d
            best_node = name

    # Fallback without monotonicity cap only if vessel is right on top of destination
    if best_node is None and target_coord is not None:
        return find_nearest_waypoint_node(coord, candidate_nodes=nodes, target_coord=None, exclude_nodes=excluded)
    return best_node, best_dist


def _edge_congestion_multiplier(coord_a, coord_b, congestion_zones):
    if not congestion_zones:
        return 1.0
    mid = ((coord_a[0] + coord_b[0]) * 0.5, (coord_a[1] + coord_b[1]) * 0.5)
    mult = 1.0
    for zone in congestion_zones:
        center = zone.get("center")
        if not center:
            continue
        radius_nm = max(12.0, float(zone.get("radius_meters", 25000)) / 1852.0)
        if haversine(mid, center) <= radius_nm or haversine(coord_b, center) <= radius_nm:
            vessel_count = int(zone.get("vessel_count", 4))
            mult += min(1.5, 0.35 + (vessel_count * 0.05))
    return mult


def _run_weighted_astar(start_node, target_node, active_graph, weather_risk=0.05, congestion_zones=None, avoid_nodes=None):
    avoid_set = set(avoid_nodes or [])
    if start_node not in WAYPOINTS or target_node not in WAYPOINTS:
        return None

    queue = [(0.0, 0.0, start_node, [], [])]
    best_g = {start_node: 0.0}

    while queue:
        f_cost, g_cost, current, coord_path, node_path = heapq.heappop(queue)
        if g_cost > best_g.get(current, float("inf")):
            continue

        next_coords = coord_path + [WAYPOINTS[current]]
        next_nodes = node_path + [current]

        if current == target_node:
            return {
                "waypoints": next_coords,
                "nodes": next_nodes,
                "cost": round(g_cost, 2),
                "distance_nm": compute_path_distance_nm(next_coords)
            }

        for nxt in active_graph.get(current, []):
            if nxt not in WAYPOINTS:
                continue
            if nxt in avoid_set and nxt != target_node:
                continue

            base_nm = haversine(WAYPOINTS[current], WAYPOINTS[nxt])
            # Penalize rearward backtracking moves that increase distance to destination beyond coastal curve tolerance
            curr_to_goal = haversine(WAYPOINTS[current], WAYPOINTS[target_node])
            nxt_to_goal = haversine(WAYPOINTS[nxt], WAYPOINTS[target_node])
            backtrack_penalty = 3.5 if (nxt_to_goal - curr_to_goal) > 85.0 else 1.0

            weather_mult = 1.0
            if nxt in EXPOSED_DEEP_SEA_NODES or current in EXPOSED_DEEP_SEA_NODES:
                weather_mult += float(weather_risk) * 1.45
            cong_mult = _edge_congestion_multiplier(WAYPOINTS[current], WAYPOINTS[nxt], congestion_zones)

            step_cost = base_nm * weather_mult * cong_mult * backtrack_penalty
            cand_g = g_cost + step_cost
            if cand_g < best_g.get(nxt, float("inf")):
                best_g[nxt] = cand_g
                h_est = haversine(WAYPOINTS[nxt], WAYPOINTS[target_node])
                heapq.heappush(queue, (cand_g + h_est, cand_g, nxt, next_coords, next_nodes))

    return None


def a_star_route(start_node, target_node, avoid_nodes=None, use_reroute_graph=False, weather_risk=0.05, congestion_zones=None):
    if target_node not in WAYPOINTS:
        return [WAYPOINTS.get(start_node, (0, 0)), (0, 0)]
    active_graph = REROUTE_GRAPH if use_reroute_graph else GRAPH
    res = _run_weighted_astar(
        start_node,
        target_node,
        active_graph,
        weather_risk=weather_risk,
        congestion_zones=congestion_zones,
        avoid_nodes=avoid_nodes
    )
    if res and len(res["waypoints"]) >= 2:
        return res["waypoints"]
    return [WAYPOINTS.get(start_node, (0, 0)), WAYPOINTS[target_node]]


def a_star_route_detailed(
    start_node,
    target_node,
    weather_risk=0.05,
    congestion_zones=None,
    scale="Global",
    avoid_nodes=None,
    use_reroute_graph=False
):
    active_graph = REROUTE_GRAPH if use_reroute_graph else GRAPH
    primary = _run_weighted_astar(
        start_node,
        target_node,
        active_graph,
        weather_risk=weather_risk,
        congestion_zones=congestion_zones,
        avoid_nodes=avoid_nodes
    )
    if not primary:
        fallback_pts = [WAYPOINTS.get(start_node, (7.284, 125.681)), WAYPOINTS.get(target_node, (1.290, 103.850))]
        return {
            "waypoints": fallback_pts,
            "nodes": [start_node, target_node],
            "distance_nm": compute_path_distance_nm(fallback_pts),
            "cost": compute_path_distance_nm(fallback_pts),
            "corridor_reason": "Direct Corridor",
            "alternate_waypoints": []
        }

    # Compute runner-up alternate corridor by penalizing/excluding primary deep-sea pivot nodes
    alt_waypoints = []
    pivot_candidates = [
        n for n in primary["nodes"]
        if n in EXPOSED_DEEP_SEA_NODES or n in ("WP_CELEBES_SEA", "WP_SULU_SEA_SOUTH", "WP_SOUTH_CHINA_SEA_SOUTH", "WP_NATUNA_SEA", "WP_MALACCA")
    ]
    if pivot_candidates:
        runner_up = _run_weighted_astar(
            start_node,
            target_node,
            active_graph,
            weather_risk=weather_risk,
            congestion_zones=congestion_zones,
            avoid_nodes=list(set(avoid_nodes or []) | {pivot_candidates[0]})
        )
        if runner_up and runner_up["waypoints"] != primary["waypoints"]:
            alt_waypoints = runner_up["waypoints"]

    used_sheltered = any(n in ("WP_CELEBES_SEA", "WP_SULU_SEA_SOUTH", "WP_SOUTH_CHINA_SEA_SOUTH", "WP_BRUNEI_ROUTE_2") for n in primary["nodes"])
    if used_sheltered and weather_risk >= 0.30:
        reason = "Sheltered Archipelagic Bypass (Weather/Congestion Optimized)"
    elif congestion_zones:
        reason = "DBSCAN Congestion-Weighted Optimal Corridor"
    else:
        reason = "Minimum-Distance Deep-Sea Corridor"

    return {
        "waypoints": primary["waypoints"],
        "nodes": primary["nodes"],
        "distance_nm": primary["distance_nm"],
        "cost": primary["cost"],
        "corridor_reason": reason,
        "alternate_waypoints": alt_waypoints
    }


def find_nearest_safe_haven(current_coord, weather_risk=0.35, congestion_zones=None, exclude_port=None):
    """Multi-target A* from vessel's exact [lat, lng] to the lowest-cost reachable Safe Harbor."""
    inland_origins = {"Panabo Wharf", "Panabo North Facility", "Central Cold Storage", "Export Processing Zone"}
    sea_nodes = [
        k for k in REROUTE_GRAPH.keys()
        if k not in ("Panabo North Facility", "Central Cold Storage", "Road_Curve_2", "Export Processing Zone")
    ]
    entry_node, entry_nm = find_nearest_waypoint_node(current_coord, sea_nodes)
    if not entry_node:
        return None

    best_haven = None
    best_total_cost = float("inf")

    for port_name in SAFE_HAVEN_PORTS:
        if port_name in inland_origins or port_name == exclude_port:
            continue
        port_coord = WAYPOINTS.get(port_name)
        if not port_coord:
            continue
        # Fast direct approach if the vessel is already right outside the refuge port (< 65 NM)
        direct_nm = haversine(current_coord, port_coord)
        if direct_nm <= 65.0:
            spliced = [list(current_coord), list(port_coord)]
            total_nm = compute_path_distance_nm(spliced)
            total_cost = total_nm
        else:
            res = _run_weighted_astar(
                entry_node,
                port_name,
                REROUTE_GRAPH,
                weather_risk=weather_risk,
                congestion_zones=congestion_zones
            )
            if not res:
                continue
            leg_pts = [list(pt) for pt in res["waypoints"]]
            # Drop entry_node if it doubles back slightly past the first segment
            if len(leg_pts) >= 2 and haversine(current_coord, leg_pts[1]) < haversine(leg_pts[0], leg_pts[1]):
                leg_pts = leg_pts[1:]
            spliced = [list(current_coord)] + leg_pts
            total_nm = compute_path_distance_nm(spliced)
            total_cost = res["cost"] + entry_nm

        if total_cost < best_total_cost:
            best_total_cost = total_cost
            best_haven = {
                "safe_port": port_name,
                "distance_nm": total_nm,
                "cost": round(total_cost, 2),
                "waypoints": spliced
            }

    return best_haven