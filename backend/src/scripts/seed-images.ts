// Real factory/parts photos for seeded inventory (Wikimedia Commons / Flickr via Openverse,
// hotlinked for demo seeding). Keyed by part-category name; the seed cycles through each pool.
// Replace with ImageKit uploads when real seller media exists.
export type SeedImage = { url: string; width: number | null; height: number | null };

export const SEED_IMAGES: Record<string, SeedImage[]> = {
  "Ball bearings": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/42/1950s_ball_bearing_129_HA_by_Swedish_company_SKF_made_in_Sweden.jpg/1280px-1950s_ball_bearing_129_HA_by_Swedish_company_SKF_made_in_Sweden.jpg", width: 1000, height: 1002 },
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/1984_deep_groove_ball_bearing_UR_6304_made_in_Czechoslovakia_by_ZKL.jpg/1280px-1984_deep_groove_ball_bearing_UR_6304_made_in_Czechoslovakia_by_ZKL.jpg", width: 1000, height: 1000 },
    { url: "https://upload.wikimedia.org/wikipedia/commons/2/2d/Ball_bearing.jpg", width: 1000, height: 977 },
  ],
  "Roller bearings": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6e/Bearing_01.JPG/1280px-Bearing_01.JPG", width: 1000, height: 665 },
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/Bearing_02.JPG/1280px-Bearing_02.JPG", width: 1000, height: 665 },
  ],
  "Pillow blocks & housings": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/02/Stainless-steel-sea-water-resistance-split-plummer-pillow-block-bearing-unit.jpg/1280px-Stainless-steel-sea-water-resistance-split-plummer-pillow-block-bearing-unit.jpg", width: 1000, height: 643 },
  ],
  "V-belts": [
    { url: "https://live.staticflickr.com/8066/8263127013_937d2fa8bf_b.jpg", width: 1024, height: 682 },
  ],
  "Timing belts": [
    { url: "https://live.staticflickr.com/3115/2363587736_b618320304_b.jpg", width: 1024, height: 768 },
  ],
  "Couplings": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Assortment_of_oil_seals.jpg/1280px-Assortment_of_oil_seals.jpg", width: 1000, height: 750 },
  ],
  "O-rings": [
    { url: "https://live.staticflickr.com/8303/7806883444_fcd437269d_b.jpg", width: 1024, height: 576 },
  ],
  "Oil seals": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4d/Assortment_of_oil_seals_2.jpg/1280px-Assortment_of_oil_seals_2.jpg", width: 1000, height: 750 },
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6c/Assortment_of_oil_seals_3.jpg/1280px-Assortment_of_oil_seals_3.jpg", width: 1000, height: 750 },
  ],
  "Proximity sensors": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c8/Inductive_proximity_sensor.jpg/1280px-Inductive_proximity_sensor.jpg", width: 1000, height: 1615 },
  ],
  "Photoelectric sensors": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/Sharp_GP2Y0A21YK_IR_proximity_sensor_cropped.jpg/1280px-Sharp_GP2Y0A21YK_IR_proximity_sensor_cropped.jpg", width: 1000, height: 495 },
  ],
  "PLC CPUs": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/25/BMA_Automation_Allen_Bradley_PLC_3.JPG/1280px-BMA_Automation_Allen_Bradley_PLC_3.JPG", width: 1000, height: 667 },
  ],
  "Contactors": [
    { url: "https://upload.wikimedia.org/wikipedia/commons/6/62/JLC1-D09-10.jpg", width: 1000, height: 1047 },
    { url: "https://upload.wikimedia.org/wikipedia/commons/b/bf/Stycznik_przemyslowy.jpg", width: 1000, height: 1329 },
  ],
  "VFDs / AC drives": [
    { url: "https://upload.wikimedia.org/wikipedia/commons/4/45/Small_variable-frequency_drive.jpg", width: 1000, height: 1148 },
  ],
  "Cylinders": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/40/Pneumatic_cylinder.jpg/1280px-Pneumatic_cylinder.jpg", width: 1000, height: 419 },
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/65/A_pneumatic_cylinder_%28Max._press_1.0MPa%29.jpg/1280px-A_pneumatic_cylinder_%28Max._press_1.0MPa%29.jpg", width: 1000, height: 406 },
  ],
  "FRL units": [
    { url: "https://upload.wikimedia.org/wikipedia/commons/f/f9/Filtro_riduttore_di_pressione_per_aria_compressa_-_Museo_scienza_tecnologia_Milano_10921_dia.jpg", width: 1000, height: 1566 },
  ],
  "Power supplies": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b1/Switching_power_supply.jpg/1280px-Switching_power_supply.jpg", width: 1000, height: 750 },
  ],
  "AC motors": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/24/Detailed_view_of_a_cutaway_electric_motor_showing_inner_components.jpg/1280px-Detailed_view_of_a_cutaway_electric_motor_showing_inner_components.jpg", width: 1000, height: 665 },
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/AC_Motor_-_Cut_Section_-_Electricity_Gallery_-_BITM_-_Kolkata_2015-05-09_6513.JPG/1280px-AC_Motor_-_Cut_Section_-_Electricity_Gallery_-_BITM_-_Kolkata_2015-05-09_6513.JPG", width: 1000, height: 664 },
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/34/3ac_motors_at_platinum_international.jpg/1280px-3ac_motors_at_platinum_international.jpg", width: 1000, height: 667 },
  ],
  "Hydraulic valves": [
    { url: "https://live.staticflickr.com/3897/14867731252_8271336b52_b.jpg", width: 1024, height: 723 },
  ],
  "Solenoid valves": [
    { url: "https://live.staticflickr.com/3207/3038096275_74e37cd5e9_b.jpg", width: 1024, height: 761 },
  ],
  "Oil filters": [
    { url: "https://live.staticflickr.com/3082/2652562115_3f5359ec36_b.jpg", width: 1024, height: 768 },
  ],
  "Ball valves": [
    { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/dc/Duplex-ball-valves-The-Alloy-Valve-Stockist-side.JPG/1280px-Duplex-ball-valves-The-Alloy-Valve-Stockist-side.JPG", width: 1000, height: 664 },
  ],
};
