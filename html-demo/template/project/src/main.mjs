import {demoConfig} from './config.mjs';
import './style.css';

document.title = demoConfig.title;
const heading = document.createElement('h1');
heading.textContent = demoConfig.title;
const status = document.createElement('p');
status.textContent = demoConfig.status;
document.querySelector('#app').replaceChildren(heading, status);
