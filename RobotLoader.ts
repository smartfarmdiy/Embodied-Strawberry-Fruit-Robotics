/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import { MujocoModule } from "./types";

/**
 * RobotLoader
 * Handles fetching robot XML files and their dependencies (meshes, textures) from remote URLs.
 * It writes these files into MuJoCo's in-memory virtual filesystem so the C++ engine can read them.
 */
export class RobotLoader {
    private mujoco: MujocoModule;

    constructor(mujocoInstance: MujocoModule) {
        this.mujoco = mujocoInstance;
    }

    /**
     * Main entry point. Downloads the main scene XML and recursively finds/downloads all included files.
     * @param onProgress Optional callback to report loading progress string.
     */
    async load(robotId: string, sceneFile: string, onProgress?: (msg: string) => void): Promise<{ isDouble: boolean, isStacking: boolean }> {
        // 1. Clean up the virtual filesystem from previous runs
        try { this.mujoco.FS.unmount('/working'); } catch (e) { /* ignore */ }
        try { this.mujoco.FS.mkdir('/working'); } catch (e) { /* ignore */ }

        const isDouble = false;
        const isStacking = robotId === 'franka_panda_stack';
        // Base URL for standard models from DeepMind's repository
        const currentRobotId = isStacking ? 'franka_emika_panda' : robotId;
        const baseUrl = `https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/main/${currentRobotId}/`;

        const downloaded = new Set<string>(); // Keep track to avoid re-downloading same file twice
        const queue: Array<string> = []; // Queue of files to process
        const parser = new DOMParser(); // For parsing XML to find dependencies

        queue.push(sceneFile);

        // Process queue until all dependencies are downloaded
        while (queue.length > 0) {
            const fname = queue.shift()!;
            if (downloaded.has(fname)) continue;
            downloaded.add(fname);

            if (onProgress) {
                onProgress(`Downloading ${fname}...`);
            }

            // Fetch file from network
            const res = await fetch(baseUrl + fname);
            if (!res.ok) {
                console.warn(`Failed to fetch ${fname}: ${res.status} ${res.statusText}`);
                continue;
            }

            // Ensure virtual directory structure exists (e.g., /working/assets/meshes/)
            const dirParts = fname.split('/');
            dirParts.pop(); // remove filename
            let currentPath = '/working';
            for (const part of dirParts) {
                currentPath += '/' + part;
                try { this.mujoco.FS.mkdir(currentPath); } catch (e) { /* ignore */ }
            }

            // If it's an XML, we might need to patch it and scan it for more dependencies
            if (fname.endsWith('.xml')) {
                let text = await res.text();
                text = this.patchSingleRobot(fname, sceneFile, isStacking, text);
                
                // Write text file to virtual FS
                this.mujoco.FS.writeFile(`/working/${fname}`, text);
                // Scan for <include file="...">, <mesh file="...">, etc.
                this.scanDependencies(text, fname, parser, downloaded, queue);
            } else {
                // Binary files (STL, PNG) just get written directly
                const buffer = new Uint8Array(await res.arrayBuffer());
                this.mujoco.FS.writeFile(`/working/${fname}`, buffer);
            }
        }
        return { isDouble, isStacking };
    }

    // Modifies the standard XMLs to add our specific demo objects (strawberries, basket)
    private patchSingleRobot(fname: string, sceneFile: string, isStacking: boolean, text: string): string {
        if (fname === sceneFile) {
            let injection = '';
            
            // Add a "tree" (strawberry plant structure)
            injection += `<body name="tree" pos="0.6 0.4 0">
                <geom type="cylinder" size="0.02 0.3" pos="0 0 0.3" rgba="0.4 0.2 0.1 1"/> <!-- Trunk -->
                
                <!-- Main Branches -->
                <geom name="branch1" type="capsule" size="0.01 0.15" pos="0.1 0 0.2" quat="0.707 0 0.707 0" rgba="0.4 0.2 0.1 1"/>
                <geom name="branch2" type="capsule" size="0.01 0.15" pos="-0.1 0 0.3" quat="0.707 0 -0.707 0" rgba="0.4 0.2 0.1 1"/>
                <geom name="branch3" type="capsule" size="0.01 0.15" pos="0 0.1 0.4" quat="0.707 0.707 0 0" rgba="0.4 0.2 0.1 1"/>
                <geom name="branch4" type="capsule" size="0.01 0.15" pos="0 -0.1 0.5" quat="0.707 -0.707 0 0" rgba="0.4 0.2 0.1 1"/>
                
                <!-- Sub Branches -->
                <geom name="branch5" type="capsule" size="0.008 0.1" pos="0.15 0.1 0.35" quat="0.5 0.5 0.5 0.5" rgba="0.4 0.2 0.1 1"/>
                <geom name="branch6" type="capsule" size="0.008 0.1" pos="-0.15 -0.1 0.45" quat="0.5 -0.5 0.5 -0.5" rgba="0.4 0.2 0.1 1"/>
                
                <!-- Leaves (Greenery) -->
                <geom type="sphere" size="0.05" pos="0.2 0 0.2" rgba="0.2 0.6 0.1 0.8"/>
                <geom type="sphere" size="0.06" pos="-0.2 0 0.3" rgba="0.2 0.6 0.1 0.8"/>
                <geom type="sphere" size="0.05" pos="0 0.2 0.4" rgba="0.2 0.6 0.1 0.8"/>
                <geom type="sphere" size="0.07" pos="0 -0.2 0.5" rgba="0.2 0.6 0.1 0.8"/>
                <geom type="sphere" size="0.08" pos="0 0 0.65" rgba="0.2 0.6 0.1 0.8"/>
                <geom type="sphere" size="0.04" pos="0.15 0.15 0.4" rgba="0.2 0.6 0.1 0.8"/>
                <geom type="sphere" size="0.04" pos="-0.15 -0.15 0.5" rgba="0.2 0.6 0.1 0.8"/>
            </body>`;

            if (isStacking) {
                // Inject 20 strawberries for picking demo
                for (let i = 0; i < 20; i++) {
                    let type = 'ripe';
                    let color = '0.9 0.1 0.1 1';
                    let size = '0.02';
                    let friction = '1.5 0.3 0.1';
                    let solref = '0.01 1';
                    let solimp = '0.95 0.99 0.001 0.5 2';
                    
                    if (i % 3 === 1) {
                        type = 'unripe';
                        color = '0.2 0.8 0.1 1';
                        size = '0.015';
                        friction = '0.3 0.05 0.01'; // Slippery
                        solref = '0.002 0.5';        // Stiff and bouncy
                        solimp = '0.9 0.95 0.001 0.5 2';
                    } else if (i % 3 === 2) {
                        type = 'overripe';
                        color = '0.5 0.0 0.1 1';
                        size = '0.025';
                        friction = '4.0 1.0 0.5';  // Sticky/High friction
                        solref = '0.05 1.5';       // Very soft and over-damped (no bounce)
                        solimp = '0.99 0.995 0.01 0.5 4';
                    }
                    
                    injection += `<body name="strawberry_${type}_${i}" pos="0.6 0.4 0.5">
                        <freejoint/>
                        <geom type="sphere" size="${size}" rgba="${color}" mass="${type === 'overripe' ? '0.03' : (type === 'unripe' ? '0.015' : '0.02')}" 
                            friction="${friction}" solref="${solref}" solimp="${solimp}" condim="4"/>
                    </body>`;
                }
                // Basket to put strawberries in
                injection += `<body name="basket" pos="0.5 -0.3 0.0"><geom type="box" size="0.12 0.12 0.005" rgba="0.6 0.4 0.2 1"/><geom type="box" size="0.12 0.01 0.05" pos="0 0.11 0.05" rgba="0.7 0.5 0.3 1"/><geom type="box" size="0.12 0.01 0.05" pos="0 -0.11 0.05" rgba="0.7 0.5 0.3 1"/><geom type="box" size="0.01 0.12 0.05" pos="0.11 0 0.05" rgba="0.7 0.5 0.3 1"/><geom type="box" size="0.01 0.12 0.05" pos="-0.11 0 0.05" rgba="0.7 0.5 0.3 1"/></body>`;
            } else {
                 // Inject single strawberry and basket
                injection += `<body name="strawberry_ripe" pos="0.6 0.4 0.4"><freejoint/><geom type="sphere" size="0.02" rgba="0.9 0.1 0.1 1" mass="0.02" friction="1.0 0.3 0.1" solref="0.01 1" solimp="0.95 0.99 0.001 0.5 2" condim="4"/></body><body name="basket" pos="0.4 -0.2 0.0"><geom type="box" size="0.12 0.12 0.005" pos="0 0 0.005" rgba="0.6 0.4 0.2 1"/><geom type="box" size="0.12 0.005 0.04" pos="0 0.12 0.04" rgba="0.6 0.4 0.2 1"/><geom type="box" size="0.005 0.12 0.04" pos="-0.12 0 0.04" rgba="0.6 0.4 0.2 1"/></body>`;
            }

            // --- Mobile Base Injection ---
            const mobileBase = `
                <body name="mobile_base" pos="0 0 0.12">
                    <freejoint/>
                    <geom name="base_link" type="box" size="0.25 0.2 0.06" rgba="0.2 0.2 0.2 1" mass="20"/>
                    <body name="wheel_fl" pos="0.2 0.18 0" quat="0.707 0.707 0 0"><joint name="wheel_fl_joint" type="hinge" axis="0 0 1"/><geom type="cylinder" size="0.12 0.05" rgba="0.1 0.1 0.1 1" friction="1 0.005 0.0001"/></body>
                    <body name="wheel_fr" pos="0.2 -0.18 0" quat="0.707 0.707 0 0"><joint name="wheel_fr_joint" type="hinge" axis="0 0 1"/><geom type="cylinder" size="0.12 0.05" rgba="0.1 0.1 0.1 1" friction="1 0.005 0.0001"/></body>
                    <body name="wheel_rl" pos="-0.2 0.18 0" quat="0.707 0.707 0 0"><joint name="wheel_rl_joint" type="hinge" axis="0 0 1"/><geom type="cylinder" size="0.12 0.05" rgba="0.1 0.1 0.1 1" friction="1 0.005 0.0001"/></body>
                    <body name="wheel_rr" pos="-0.2 -0.18 0" quat="0.707 0.707 0 0"><joint name="wheel_rr_joint" type="hinge" axis="0 0 1"/><geom type="cylinder" size="0.12 0.05" rgba="0.1 0.1 0.1 1" friction="1 0.005 0.0001"/></body>
                </body>`;
            
            text = text.replace('</worldbody>', injection + mobileBase + '</worldbody>');
            
            // Add actuators for wheels
            const actuators = `
            <velocity name="drive_fl" joint="wheel_fl_joint" kv="10"/>
            <velocity name="drive_fr" joint="wheel_fr_joint" kv="10"/>
            <velocity name="drive_rl" joint="wheel_rl_joint" kv="10"/>
            <velocity name="drive_rr" joint="wheel_rr_joint" kv="10"/>
            `;
            if (text.includes('</actuator>')) {
                text = text.replace('</actuator>', actuators + '</actuator>');
            } else {
                text = text.replace('</mujoco>', '<actuator>' + actuators + '</actuator></mujoco>');
            }

            // Add a weld constraint to attach the robot (link0) to the mobile base
            const equality = `
            <equality>
                <weld body1="mobile_base" body2="link0" relpose="0.15 0 0.06 1 0 0 0"/>
            </equality>
            `;
            if (text.includes('</equality>')) {
                text = text.replace('</equality>', equality.replace('<equality>', '').replace('</equality>', '') + '</equality>');
            } else {
                text = text.replace('</mujoco>', equality + '</mujoco>');
            }
        }

        // Ensure Panda has a named gripper actuator and a TCP site for IK
        if (fname.endsWith('panda.xml')) {
            // Change robot arm shape and color
            // Replace capsules with boxes and change color to industrial yellow
            text = text.replace(/type="capsule"/g, 'type="box"');
            text = text.replace(/rgba="1 1 1 1"/g, 'rgba="1 0.8 0 1"'); // Industrial Yellow
            text = text.replace(/rgba="0.1 0.1 0.1 1"/g, 'rgba="0.2 0.2 0.2 1"'); // Darker joints
            
            text = text.replace(/(<body[^>]*name=["']hand["'][^>]*>)/, '$1<site name="tcp" pos="0 0 0.1" size="0.01" rgba="1 0 0 0.5" group="1"/>').replace(/name=["']actuator8["']/, 'name="gripper"');
        }
        
        return text;
    }

    // Finds all files referenced in the XML so we can download them too
    private scanDependencies(xmlString: string, currentFile: string, parser: DOMParser, downloaded: Set<string>, queue: string[]) {
        const xmlDoc = parser.parseFromString(xmlString, 'text/xml');
        
        // Check if the XML defines specific directories for assets
        const compiler = xmlDoc.querySelector('compiler');
        const meshDir = compiler?.getAttribute('meshdir') || '';
        const textureDir = compiler?.getAttribute('texturedir') || '';
        
        // Calculate relative path of current file
        const currentDir = currentFile.includes('/') ? currentFile.substring(0, currentFile.lastIndexOf('/') + 1) : '';

        // Find all elements with a 'file' attribute
        xmlDoc.querySelectorAll('[file]').forEach(el => {
            const fileAttr = el.getAttribute('file');
            if (!fileAttr) return;
            
            // Prepend appropriate directory based on tag type
            let prefix = '';
            if (el.tagName.toLowerCase() === 'mesh') {
                prefix = meshDir ? meshDir + '/' : '';
            } else if (['texture', 'hfield'].includes(el.tagName.toLowerCase())) {
                prefix = textureDir ? textureDir + '/' : '';
            }
            
            // Normalize path (resolve '..' and '.')
            let fullPath = (currentDir + prefix + fileAttr).replace(/\/\//g, '/');
            const parts = fullPath.split('/');
            const norm: string[] = [];
            for (const p of parts) { if (p === '..') norm.pop(); else if (p !== '.') norm.push(p); }
            fullPath = norm.join('/');
            
            // Add to queue if we haven't seen it yet
            if (!downloaded.has(fullPath)) queue.push(fullPath);
        });
    }
}
