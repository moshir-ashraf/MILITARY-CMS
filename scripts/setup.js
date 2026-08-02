const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const rootPath = path.join(__dirname, '..');
const visionServicePath = path.join(rootPath, 'vision-service');
const venvPath = path.join(visionServicePath, '.venv');
const requirementsPath = path.join(visionServicePath, 'requirements.txt');

function run(command, args, options = {}) {
    const result = spawnSync(command, args, {
        cwd: rootPath,
        stdio: 'inherit',
        shell: false,
        ...options
    });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        throw new Error(`${command} ${args.join(' ')} failed with exit code ${result.status}`);
    }
}

function commandExists(command) {
    const result = process.platform === 'win32'
        ? spawnSync('where', [command], { stdio: 'ignore', shell: true })
        : spawnSync('sh', ['-c', `command -v ${command}`], { stdio: 'ignore' });
    return result.status === 0;
}

function ensureNodeDependencies() {
    const packageLock = path.join(rootPath, 'package-lock.json');
    const nodeModules = path.join(rootPath, 'node_modules');
    if (fs.existsSync(nodeModules)) {
        console.log('Node dependencies already present.');
        return;
    }
    if (!fs.existsSync(packageLock)) {
        throw new Error('package-lock.json not found. Cannot bootstrap Node dependencies safely.');
    }
    console.log('Installing Node dependencies...');
    run('npm', ['install']);
}

function getPythonExecutable() {
    if (process.platform === 'win32') {
        const candidates = [
            path.join(venvPath, 'Scripts', 'python.exe'),
            path.join(venvPath, 'Scripts', 'python'),
            'py',
            'python',
            'python3'
        ];
        return candidates.find((candidate) => {
            if (candidate.includes(path.sep)) {
                return fs.existsSync(candidate);
            }
            return commandExists(candidate);
        }) || null;
    }

    const candidates = [
        path.join(venvPath, 'bin', 'python'),
        path.join(venvPath, 'bin', 'python3'),
        'python3',
        'python'
    ];
    return candidates.find((candidate) => {
        if (candidate.includes(path.sep)) {
            return fs.existsSync(candidate);
        }
        return commandExists(candidate);
    }) || null;
}

function createVirtualEnvironment() {
    const pythonBinary = path.join(venvPath, process.platform === 'win32' ? 'Scripts' : 'bin', process.platform === 'win32' ? 'python.exe' : 'python');
    const pythonBinaryAlt = path.join(venvPath, process.platform === 'win32' ? 'Scripts' : 'bin', 'python3');
    if (fs.existsSync(pythonBinary) || fs.existsSync(pythonBinaryAlt)) {
        console.log('Python virtual environment already present.');
        return;
    }

    if (commandExists('uv')) {
        console.log('Creating local Python environment with uv...');
        run('uv', ['venv', venvPath]);
        return;
    }

    const basePython = process.platform === 'win32' && commandExists('py')
        ? 'py'
        : commandExists('python3')
            ? 'python3'
            : commandExists('python')
                ? 'python'
                : null;

    if (!basePython) {
        throw new Error('No Python launcher found. Install Python 3.10+ or uv first.');
    }

    console.log('Creating local Python environment with the system Python launcher...');
    if (basePython === 'py') {
        run(basePython, ['-3', '-m', 'venv', venvPath]);
        return;
    }
    run(basePython, ['-m', 'venv', venvPath]);
}

function installVisionDependencies() {
    if (!fs.existsSync(requirementsPath)) {
        throw new Error(`Missing requirements file: ${requirementsPath}`);
    }

    const python = getPythonExecutable();
    if (!python) {
        throw new Error('Python executable not found inside the local environment.');
    }

    console.log('Ensuring pip is available in the local Python environment...');
    try {
        if (typeof python === 'string' && python === 'py') {
            run(python, ['-3', '-m', 'ensurepip', '--upgrade']);
        } else {
            run(python, ['-m', 'ensurepip', '--upgrade']);
        }
    } catch (error) {
        console.log('ensurepip did not complete cleanly; continuing to pip installation if possible.');
    }

    console.log('Installing vision service Python dependencies...');
    if (typeof python === 'string' && python === 'py') {
        run(python, ['-3', '-m', 'pip', 'install', '-r', requirementsPath]);
        return;
    }

    if (path.isAbsolute(python)) {
        run(python, ['-m', 'pip', 'install', '-r', requirementsPath]);
        return;
    }

    run(python, ['-m', 'pip', 'install', '-r', requirementsPath]);
}

function main() {
    console.log('Bootstrapping local CMS workspace...');
    ensureNodeDependencies();
    createVirtualEnvironment();
    installVisionDependencies();
    console.log('Local setup complete.');
}

try {
    main();
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}