// 패널에 쓰는 선 아이콘(24×24, stroke). 외부 글꼴·파일 없이 SVG로 그린다.
// Kubai Icons 선형 세트(https://github.com/kubai087/kubai-icons)를 선 굵기 2로 옮겼다(로고는 panel.js의 brandLogo).
// 층마다 data-l이 있어 panel.css가 단추에 마우스를 올릴 때 그 층만 움직인다.
//
// Kubai Icons — MIT License
// Copyright (c) 2026 Kubai087 and the Kubai Icons contributors
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation
// the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
// to permit persons to whom the Software is furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included in all copies or substantial portions
// of the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
// THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
// CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
// DEALINGS IN THE SOFTWARE.
'use strict';

const ICON_PATHS = {
  /** GitBell 로고: 종 위에 고양이 귀(앱 아이콘·트레이와 같은 모양). */
  bell: '<g data-l="all"><g data-l="body"><path d="M6 10C6 6.686 8.686 4 12 4L12 4C15.314 4 18 6.686 18 10L18 15L6 15Z"/></g><g data-l="rim"><path d="M4 15L20 15"/></g><g data-l="clapper"><path d="M10 18.6C10 18.529 10 18.293 10.146 18.146C10.293 18 10.528 18 10.6 18L13.4 18C13.472 18 13.707 18 13.854 18.146C14 18.293 14 18.529 14 18.6L14 19C14 20.105 13.105 21 12 21L12 21C10.895 21 10 20.105 10 19Z" fill="currentColor" stroke="none"/></g></g>',
  search: '<g data-l="all"><g data-l="lens"><path d="M4 10A6 6 0 1 1 16 10A6 6 0 1 1 4 10Z"/></g><g data-l="handle"><path d="M14.243 14.243L20 20"/></g></g>',
  checkCircle: '<g data-l="all"><g data-l="ring"><path d="M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z"/></g><g data-l="check"><path d="M7.652 12.385L10.705 15.438L16.348 9.24" pathLength="1"/></g></g>',
  refresh: '<g data-l="all"><g data-l="arc"><path d="M19.471 13.05A7.75 7.75 0 1 1 16.195 6.027"/></g><g data-l="head"><path d="M15.047 2.72L16.195 6.027L12.889 7.175"/></g></g>',
  settings: '<g data-l="all"><g data-l="gear"><path d="M9.479 5.914C9.336 5.973 9.191 5.833 9.245 5.688L9.898 3.942C9.968 3.756 10.103 3.392 10.386 3.196C10.669 3 11.057 3 11.255 3L12.745 3C12.943 3 13.331 3 13.614 3.196C13.897 3.392 14.032 3.756 14.102 3.942L14.755 5.688C14.809 5.833 14.664 5.973 14.521 5.914L14.521 5.914C14.378 5.855 14.374 5.653 14.515 5.589L16.212 4.816C16.393 4.733 16.745 4.572 17.084 4.634C17.423 4.695 17.697 4.969 17.837 5.11L18.89 6.163C19.031 6.303 19.305 6.577 19.366 6.916C19.428 7.255 19.267 7.607 19.184 7.788L18.411 9.485C18.347 9.626 18.145 9.622 18.086 9.479L18.086 9.479C18.027 9.336 18.167 9.191 18.312 9.245L20.058 9.898C20.244 9.968 20.608 10.103 20.804 10.386C21 10.669 21 11.057 21 11.255L21 12.745C21 12.943 21 13.331 20.804 13.614C20.608 13.897 20.244 14.032 20.058 14.102L18.312 14.755C18.167 14.809 18.027 14.664 18.086 14.521L18.086 14.521C18.145 14.378 18.347 14.374 18.411 14.515L19.184 16.212C19.267 16.393 19.428 16.745 19.366 17.084C19.305 17.423 19.031 17.697 18.89 17.837L17.837 18.89C17.697 19.031 17.423 19.305 17.084 19.366C16.745 19.428 16.393 19.267 16.212 19.184L14.515 18.411C14.374 18.347 14.378 18.145 14.521 18.086L14.521 18.086C14.664 18.027 14.809 18.167 14.755 18.312L14.102 20.058C14.032 20.244 13.897 20.608 13.614 20.804C13.331 21 12.943 21 12.745 21L11.255 21C11.057 21 10.669 21 10.386 20.804C10.103 20.608 9.968 20.244 9.898 20.058L9.245 18.312C9.191 18.167 9.336 18.027 9.479 18.086L9.479 18.086C9.622 18.145 9.626 18.347 9.485 18.411L7.788 19.184C7.607 19.267 7.255 19.428 6.916 19.366C6.577 19.305 6.303 19.031 6.163 18.89L5.11 17.837C4.969 17.697 4.695 17.423 4.634 17.084C4.572 16.745 4.733 16.393 4.816 16.212L5.589 14.515C5.653 14.374 5.855 14.378 5.914 14.521L5.914 14.521C5.973 14.664 5.833 14.809 5.688 14.755L3.942 14.102C3.756 14.032 3.392 13.897 3.196 13.614C3 13.331 3 12.943 3 12.745L3 11.255C3 11.057 3 10.669 3.196 10.386C3.392 10.103 3.756 9.968 3.942 9.898L5.688 9.245C5.833 9.191 5.973 9.336 5.914 9.479L5.914 9.479C5.855 9.622 5.653 9.626 5.589 9.485L4.816 7.788C4.733 7.607 4.572 7.255 4.634 6.916C4.695 6.577 4.969 6.303 5.11 6.163L6.163 5.11C6.303 4.969 6.577 4.695 6.916 4.634C7.255 4.572 7.607 4.733 7.788 4.816L9.485 5.589C9.626 5.653 9.622 5.855 9.479 5.914Z"/></g><g data-l="hole"><path d="M9.375 12A2.625 2.625 0 1 1 14.625 12A2.625 2.625 0 1 1 9.375 12Z"/></g></g>',
  chevronLeft: '<g data-l="all"><g data-l="chev"><path d="M14.5 6L8.5 12L14.5 18"/></g></g>',
  chevronDown: '<g data-l="all"><g data-l="chev"><path d="M6 9.5L12 15.5L18 9.5"/></g></g>',
  folder: '<g data-l="all"><g data-l="folder"><path d="M3 7.7C3 6.585 3 5.879 3.439 5.439C3.879 5 4.585 5 5.7 5L7.923 5C8.45 5 8.825 5 9.123 5.151C9.422 5.302 9.643 5.605 9.955 6.03L10.915 7.338C11.115 7.611 11.257 7.806 11.449 7.903C11.641 8 11.882 8 12.221 8L16.5 8C18.357 8 19.536 8 20.268 8.732C21 9.464 21 10.643 21 12.5L21 13.6C21 15.829 21 17.243 20.121 18.121C19.243 19 17.829 19 15.6 19L8.4 19C6.171 19 4.757 19 3.879 18.121C3 17.243 3 15.829 3 13.6Z"/></g><g data-l="front"><path d="M7.4 12L16.6 12"/></g></g>',
  sort: '<g data-l="all"><g data-l="a1"><path d="M8 20L8 4M4 8L8 4L12 8"/></g><g data-l="a2"><path d="M16 4L16 20M20 16L16 20L12 16"/></g></g>',
  x: '<g data-l="all"><g data-l="x"><path d="M6 6L18 18M18 6L6 18"/></g></g>',
  check: '<g data-l="all"><g data-l="check"><path d="M4 11.785L9.617 17.402L20 5.998" pathLength="1"/></g></g>',
  pullRequest: '<g data-l="all"><g data-l="main"><path d="M6 8.25L6 15.75"/></g><g data-l="req"><path d="M18 15.75V9A3 3 0 0 0 15 6H13" pathLength="1"/></g><g data-l="n1"><path d="M3.75 6A2.25 2.25 0 1 1 8.25 6A2.25 2.25 0 1 1 3.75 6Z"/></g><g data-l="n2"><path d="M3.75 18A2.25 2.25 0 1 1 8.25 18A2.25 2.25 0 1 1 3.75 18Z"/></g><g data-l="n3"><path d="M15.75 18A2.25 2.25 0 1 1 20.25 18A2.25 2.25 0 1 1 15.75 18Z"/></g></g>',
  merge: '<g data-l="all"><g data-l="main"><path d="M7 8.25L7 15.75"/></g><g data-l="merge"><path d="M16.75 12H10.75L10.75 12A3.75 3.75 0 0 1 7 8.25" pathLength="1"/></g><g data-l="n1"><path d="M4.75 6A2.25 2.25 0 1 1 9.25 6A2.25 2.25 0 1 1 4.75 6Z"/></g><g data-l="n2"><path d="M4.75 18A2.25 2.25 0 1 1 9.25 18A2.25 2.25 0 1 1 4.75 18Z"/></g><g data-l="n3"><path d="M16.75 12A2.25 2.25 0 1 1 21.25 12A2.25 2.25 0 1 1 16.75 12Z"/></g></g>',
  exclamation: '<g data-l="all"><g data-l="stem"><path d="M12 3L12 15.32"/></g><g data-l="dot"><path d="M10.16 20.16A1.84 1.84 0 1 1 13.84 20.16A1.84 1.84 0 1 1 10.16 20.16Z" fill="currentColor" stroke="none"/></g></g>',
  eye: '<g data-l="all"><g data-l="eye"><path d="M3 12A9.75 9.75 0 0 1 21 12A9.75 9.75 0 0 1 3 12Z"/></g><g data-l="iris"><path d="M9.5 12A2.5 2.5 0 1 1 14.5 12A2.5 2.5 0 1 1 9.5 12Z"/></g></g>',
  comment: '<g data-l="all"><g data-l="bubble"><path d="M3 11.3C3 8.7 3 7.05 4.025 6.025C5.05 5 6.7 5 9.3 5L14.7 5C17.3 5 18.95 5 19.975 6.025C21 7.05 21 8.7 21 11.3L21 12.7C21 15.3 21 16.95 19.975 17.975C18.95 19 17.3 19 14.7 19L3 19Z"/></g><g data-l="d0"><path d="M5.84 12A1.46 1.46 0 1 1 8.76 12A1.46 1.46 0 1 1 5.84 12Z" fill="currentColor" stroke="none"/></g><g data-l="d1"><path d="M10.54 12A1.46 1.46 0 1 1 13.46 12A1.46 1.46 0 1 1 10.54 12Z" fill="currentColor" stroke="none"/></g><g data-l="d2"><path d="M15.24 12A1.46 1.46 0 1 1 18.16 12A1.46 1.46 0 1 1 15.24 12Z" fill="currentColor" stroke="none"/></g></g>',
  arrowUp: '<g data-l="all"><g data-l="arrow"><path d="M12 20.7L12 4.7M7 9.7L12 4.7L17 9.7"/></g></g>',
  forcePush: '<g data-l="all"><g data-l="arc"><path d="M4.529 13.05A7.75 7.75 0 1 0 7.805 6.027"/></g><g data-l="head"><path d="M11.111 7.175L7.805 6.027L8.953 2.72"/></g></g>',
  branch: '<g data-l="all"><g data-l="main"><path d="M6 4.5L6 16.25"/></g><g data-l="branch"><path d="M8.25 18.5A9.75 9.75 0 0 0 18 8.75" pathLength="1"/></g><g data-l="n1"><path d="M15.75 6.5A2.25 2.25 0 1 1 20.25 6.5A2.25 2.25 0 1 1 15.75 6.5Z"/></g><g data-l="n2"><path d="M3.75 18.5A2.25 2.25 0 1 1 8.25 18.5A2.25 2.25 0 1 1 3.75 18.5Z"/></g></g>',
  person: '<g data-l="all"><g data-l="head"><path d="M8.125 7.5A3.875 3.875 0 1 1 15.875 7.5A3.875 3.875 0 1 1 8.125 7.5Z"/></g><g data-l="body"><path d="M5 18.889C5 16.741 6.741 15 8.889 15L15.111 15C17.259 15 19 16.741 19 18.889L19 18.889C19 19.503 18.503 20 17.889 20L6.111 20C5.497 20 5 19.503 5 18.889Z"/></g></g>',
  warning: '<g data-l="all"><g data-l="tri"><path d="M8.126 7.142C9.725 4.436 10.573 3 12 3C13.427 3 14.275 4.436 15.874 7.142L18.869 12.211C20.525 15.013 21.391 16.478 20.671 17.739C19.952 19 18.25 19 14.995 19L9.005 19C5.75 19 4.048 19 3.329 17.739C2.609 16.478 3.475 15.013 5.131 12.211Z"/></g><g data-l="stem"><path d="M12 7.5L12 10.8"/></g><g data-l="dot"><path d="M10.4 14.9A1.6 1.6 0 1 1 13.6 14.9A1.6 1.6 0 1 1 10.4 14.9Z" fill="currentColor" stroke="none"/></g></g>',
  download: '<g data-l="all"><g data-l="encl"><path d="M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z"/></g><g data-l="arrow"><path d="M12 4.3L12 18.3M17 13.3L12 18.3L7 13.3" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" transform="translate(12 12) scale(0.5) translate(-12 -12)"/></g><g data-l="head" opacity="0"><path d="M12 18.3L17 13.3L17 11.3L7 11.3L7 13.3Z" fill="currentColor" stroke="none" transform="translate(12 12) scale(0.5) translate(-12 -12)"/></g></g>',
  power: '<g data-l="all"><g data-l="ring"><path d="M17.162 4.628A9 9 0 1 1 6.838 4.628" pathLength="1"/></g><g data-l="stem"><path d="M12 3L12 10.4" pathLength="1"/></g></g>',
  send: '<g data-l="all"><g data-l="plane"><path d="M5.84 12.882C3.388 12.146 2.383 11.845 2.346 10.993C2.308 10.141 3.283 9.753 5.661 8.806L16.838 4.356C18.762 3.59 19.644 3.239 20.202 3.798C20.761 4.356 20.41 5.238 19.644 7.162L15.194 18.339C14.247 20.717 13.859 21.692 13.007 21.654C12.155 21.617 11.854 20.612 11.118 18.16L10.039 14.564C9.982 14.373 9.941 14.237 9.852 14.148C9.763 14.059 9.627 14.018 9.436 13.961Z"/></g><g data-l="fold"><path d="M9.9 14.1L16.28 7.72"/></g></g>',
  speaker: '<g data-l="all"><g data-l="speaker"><path d="M3 9.972C3 9.903 3 9.054 3.527 8.527C4.054 8 4.903 8 4.972 8L4.972 8C4.98 8 5.093 8 5.188 7.967C5.284 7.934 5.373 7.864 5.379 7.859L5.502 7.762C6.946 6.622 7.647 6.068 8.323 6.396C9 6.724 9 7.617 9 9.457L9 14.543C9 16.383 9 17.276 8.323 17.604C7.647 17.932 6.946 17.378 5.502 16.238L5.379 16.141C5.373 16.136 5.284 16.066 5.188 16.033C5.093 16 4.98 16 4.972 16L4.972 16C4.903 16 4.054 16 3.527 15.473C3 14.946 3 14.097 3 14.028Z"/></g><g data-l="w1"><path d="M12.621 9.879A3 3 0 0 1 12.621 14.121"/></g><g data-l="w2"><path d="M15.273 7.227A6.75 6.75 0 0 1 15.273 16.773"/></g></g>',
  eyeOff: '<defs><mask id="eyeOff-m0" maskUnits="userSpaceOnUse" x="-6" y="-6" width="36" height="36"><rect x="-6" y="-6" width="36" height="36" fill="#fff"/><g data-l="slash"><path d="M5.119 3.881L20.119 18.881" fill="none" stroke="#000" stroke-width="3.75" stroke-linecap="round" pathLength="1"/></g></mask><mask id="eyeOff-m1" maskUnits="userSpaceOnUse" x="-6" y="-6" width="36" height="36"><rect x="-6" y="-6" width="36" height="36" fill="#fff"/><g data-l="slash"><path d="M5.119 3.881L20.119 18.881" fill="none" stroke="#000" stroke-width="3.75" stroke-linecap="round" pathLength="1"/></g></mask></defs><g data-l="all"><g mask="url(#eyeOff-m0)"><g data-l="eye"><path d="M3 12A9.75 9.75 0 0 1 21 12A9.75 9.75 0 0 1 3 12Z"/></g></g><g mask="url(#eyeOff-m1)"><g data-l="iris"><path d="M13.768 13.768A2.5 2.5 0 0 1 10.232 10.232"/></g></g><g data-l="slash"><path d="M5.207 5.207L18.793 18.793" pathLength="1"/></g></g>',
  cpu: '<g data-l="all"><g data-l="pins"><path d="M9 4L9 6M9 20L9 18M4 9L6 9M20 9L18 9M15 4L15 6M15 20L15 18M4 15L6 15M20 15L18 15"/></g><g data-l="chip"><path d="M6 10.5C6 8.643 6 7.464 6.732 6.732C7.464 6 8.643 6 10.5 6L13.5 6C15.357 6 16.536 6 17.268 6.732C18 7.464 18 8.643 18 10.5L18 13.5C18 15.357 18 16.536 17.268 17.268C16.536 18 15.357 18 13.5 18L10.5 18C8.643 18 7.464 18 6.732 17.268C6 16.536 6 15.357 6 13.5Z"/></g><g data-l="core"><path d="M10 10.9C10 10.528 10 10.293 10.146 10.146C10.293 10 10.528 10 10.9 10L13.1 10C13.472 10 13.707 10 13.854 10.146C14 10.293 14 10.528 14 10.9L14 13.1C14 13.472 14 13.707 13.854 13.854C13.707 14 13.472 14 13.1 14L10.9 14C10.528 14 10.293 14 10.146 13.854C10 13.707 10 13.472 10 13.1Z"/></g></g>',
  hash: '<g data-l="all"><g data-l="h1"><path d="M4 9L20 9" pathLength="1"/></g><g data-l="h2"><path d="M4 15L20 15" pathLength="1"/></g><g data-l="v1"><path d="M9.89 3.994L8.11 20.006" pathLength="1"/></g><g data-l="v2"><path d="M15.89 3.994L14.11 20.006" pathLength="1"/></g></g>',
  clock: '<g data-l="all"><g data-l="face"><path d="M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z"/></g><g data-l="min"><path d="M12 12L12 7"/></g><g data-l="hour"><path d="M12 12L15.9 14.25"/></g></g>',
  circleDot: '<g data-l="all"><g data-l="ring"><path d="M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z"/></g><g data-l="dot"><path d="M9 12A3 3 0 1 1 15 12A3 3 0 1 1 9 12Z" fill="currentColor" stroke="none"/></g></g>',
  hourglass: '<g data-l="all"><g data-l="glass"><path d="M7.5 3L16.5 3L13.581 11.083C13.444 11.461 13.345 11.737 13.345 12C13.345 12.263 13.444 12.539 13.581 12.917L16.5 21L7.5 21L10.419 12.917C10.556 12.539 10.655 12.263 10.655 12C10.655 11.737 10.556 11.461 10.419 11.083Z"/></g><g data-l="sand"><path d="M9 21L15 21L13.198 18.297C12.704 17.555 12.428 17.142 12 17.142C11.572 17.142 11.296 17.555 10.802 18.297Z" fill="currentColor" stroke="none"/></g><g data-l="bars"><path d="M6 3L18 3M6 21L18 21"/></g></g>',
  filter: '<g data-l="all"><g data-l="l0"><path d="M4 6L20 6"/></g><g data-l="l1"><path d="M7.5 13L16.5 13"/></g><g data-l="l2"><path d="M11 20L13 20"/></g></g>',
  question: '<g data-l="all"><g data-l="ring"><path d="M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z"/></g><g data-l="hook"><path d="M9.585 8.453A2.5 2.5 0 1 1 12 11.6V12.8"/></g><g data-l="dot"><path d="M10.4 16.9A1.6 1.6 0 1 1 13.6 16.9A1.6 1.6 0 1 1 10.4 16.9Z" fill="currentColor" stroke="none"/></g></g>',
  calendar: '<g data-l="all"><g data-l="box"><path d="M4 10.3C4 7.7 4 6.05 5.025 5.025C6.05 4 7.7 4 10.3 4L13.7 4C16.3 4 17.95 4 18.975 5.025C20 6.05 20 7.7 20 10.3L20 13.7C20 16.3 20 17.95 18.975 18.975C17.95 20 16.3 20 13.7 20L10.3 20C7.7 20 6.05 20 5.025 18.975C4 17.95 4 16.3 4 13.7Z"/></g><g data-l="band"><path d="M5 8L19 8"/></g><g data-l="d0"><path d="M6.88 11.96A1.1199999999999999 1.1199999999999999 0 1 1 9.12 11.96A1.1199999999999999 1.1199999999999999 0 1 1 6.88 11.96Z" fill="currentColor" stroke="none"/></g><g data-l="d1"><path d="M10.88 11.96A1.1199999999999999 1.1199999999999999 0 1 1 13.12 11.96A1.1199999999999999 1.1199999999999999 0 1 1 10.88 11.96Z" fill="currentColor" stroke="none"/></g><g data-l="d2"><path d="M14.88 11.96A1.1199999999999999 1.1199999999999999 0 1 1 17.12 11.96A1.1199999999999999 1.1199999999999999 0 1 1 14.88 11.96Z" fill="currentColor" stroke="none"/></g><g data-l="d3"><path d="M6.88 16.04A1.1199999999999999 1.1199999999999999 0 1 1 9.12 16.04A1.1199999999999999 1.1199999999999999 0 1 1 6.88 16.04Z" fill="currentColor" stroke="none"/></g><g data-l="d4"><path d="M10.88 16.04A1.1199999999999999 1.1199999999999999 0 1 1 13.12 16.04A1.1199999999999999 1.1199999999999999 0 1 1 10.88 16.04Z" fill="currentColor" stroke="none"/></g><g data-l="d5"><path d="M14.88 16.04A1.1199999999999999 1.1199999999999999 0 1 1 17.12 16.04A1.1199999999999999 1.1199999999999999 0 1 1 14.88 16.04Z" fill="currentColor" stroke="none"/></g></g>',
  undo: '<g data-l="all"><g data-l="arrow"><path d="M4 9L14.5 9A5.5 5.5 0 0 1 14.5 20L10 20M9 14L4 9L9 4"/></g></g>',
  external: '<g data-l="all"><g data-l="box"><path d="M10 7H6.5A2.5 2.5 0 0 0 4 9.5V17.5A2.5 2.5 0 0 0 6.5 20H14.5A2.5 2.5 0 0 0 17 17.5V14"/></g><g data-l="arrow"><path d="M11 13L20 4M14.343 4L20 4L20 9.657"/></g></g>',
  copy: '<defs><mask id="copy-m0" maskUnits="userSpaceOnUse" x="-6" y="-6" width="36" height="36"><rect x="-6" y="-6" width="36" height="36" fill="#fff"/><g data-l="front"><path d="M9 13.05C9 11.378 9 10.318 9.659 9.659C10.318 9 11.378 9 13.05 9L15.95 9C17.622 9 18.682 9 19.341 9.659C20 10.318 20 11.378 20 13.05L20 15.95C20 17.622 20 18.682 19.341 19.341C18.682 20 17.622 20 15.95 20L13.05 20C11.378 20 10.318 20 9.659 19.341C9 18.682 9 17.622 9 15.95Z" fill="#000" stroke="#000" stroke-width="5.5" stroke-linejoin="round"/></g></mask></defs><g data-l="all"><g mask="url(#copy-m0)"><g data-l="back"><path d="M4 8.05C4 6.378 4 5.318 4.659 4.659C5.318 4 6.378 4 8.05 4L10.95 4C12.622 4 13.682 4 14.341 4.659C15 5.318 15 6.378 15 8.05L15 10.95C15 12.622 15 13.682 14.341 14.341C13.682 15 12.622 15 10.95 15L8.05 15C6.378 15 5.318 15 4.659 14.341C4 13.682 4 12.622 4 10.95Z"/></g></g><g data-l="front"><path d="M9 13.05C9 11.378 9 10.318 9.659 9.659C10.318 9 11.378 9 13.05 9L15.95 9C17.622 9 18.682 9 19.341 9.659C20 10.318 20 11.378 20 13.05L20 15.95C20 17.622 20 18.682 19.341 19.341C18.682 20 17.622 20 15.95 20L13.05 20C11.378 20 10.318 20 9.659 19.341C9 18.682 9 17.622 9 15.95Z"/></g></g>',
  link: '<g data-l="all"><g data-l="left"><path d="M10.25 8H7A4 4 0 0 0 7 16H10.25"/></g><g data-l="right"><path d="M13.75 8H17A4 4 0 0 1 17 16H13.75"/></g><g data-l="bar"><path d="M8 12L16 12"/></g></g>',
  lock: '<g data-l="all"><g data-l="shackle"><path d="M8 11V7A4 4 0 0 1 16 7V11"/></g><g data-l="body"><path d="M5 16C5 14.171 5 12.757 5.879 11.879C6.757 11 8.171 11 10 11L14 11C15.829 11 17.243 11 18.121 11.879C19 12.757 19 14.171 19 16L19 16C19 17.829 19 19.243 18.121 20.121C17.243 21 15.829 21 14 21L10 21C8.171 21 6.757 21 5.879 20.121C5 19.243 5 17.829 5 16Z"/></g><g data-l="hole"><path d="M12 14.9L12 17.175"/></g></g>',
  userPlus: '<g data-l="all"><g data-l="head"><path d="M8.125 7.5A3.875 3.875 0 1 1 15.875 7.5A3.875 3.875 0 1 1 8.125 7.5Z"/></g><g data-l="body"><path d="M11.701 20L6.111 20C5.497 20 5 19.503 5 18.889C5 16.741 6.741 15 8.889 15"/></g><g data-l="badge"><path d="M17 14L17 20M14 17L20 17"/></g></g>',
  moon: '<g data-l="all"><g data-l="moon"><path d="M11.56 2.272A9.05 9.05 0 1 0 21.678 12.39A8 8 0 0 1 11.56 2.272Z"/></g></g>',
  alarm: '<g data-l="all"><g data-l="bells"><path d="M2.907 7.75A10.5 10.5 0 0 1 8.409 3.133M15.591 3.133A10.5 10.5 0 0 1 21.093 7.75"/></g><g data-l="feet"><path d="M7.985 18.734L6.15 21.355M16.015 18.734L17.85 21.355"/></g><g data-l="face"><path d="M5 13A7 7 0 1 1 19 13A7 7 0 1 1 5 13Z"/></g><g data-l="min"><path d="M12 13L12 9.5"/></g><g data-l="hour"><path d="M12 13L14.728 14.575"/></g></g>',
  bookmark: '<g data-l="all"><g data-l="bookmark"><path d="M6 7.5C6 5.643 6 4.464 6.732 3.732C7.464 3 8.643 3 10.5 3L13.5 3C15.357 3 16.536 3 17.268 3.732C18 4.464 18 5.643 18 7.5L18 18.974C18 19.52 18 20.18 17.59 20.59C17.18 21 16.52 21 15.974 21L15.974 21C15.873 21 15.735 21 15.621 20.951C15.507 20.902 15.412 20.802 15.343 20.729L12 17.2L8.657 20.729C8.588 20.802 8.493 20.902 8.379 20.951C8.265 21 8.127 21 8.026 21L8.026 21C7.48 21 6.82 21 6.41 20.59C6 20.18 6 19.52 6 18.974Z"/></g></g>',
  plus: '<g data-l="all"><g data-l="plus"><path d="M12 4L12 20M4 12L20 12"/></g></g>',
  palette: '<g data-l="all"><g data-l="palette"><path d="M12 3A9 9 0 0 0 12 21C13.1 21 13.8 20.2 13.8 19.2C13.8 18.7 13.6 18.3 13.3 17.9C13 17.6 12.8 17.2 12.8 16.7C12.8 15.7 13.6 15 14.6 15L16.5 15C19 15 21 13 21 10.5C21 6.4 17 3 12 3Z"/></g><g data-l="dots"><path d="M6.4 10.5A1.1 1.1 0 1 1 8.6 10.5A1.1 1.1 0 1 1 6.4 10.5ZM8.9 7A1.1 1.1 0 1 1 11.1 7A1.1 1.1 0 1 1 8.9 7ZM13.4 7A1.1 1.1 0 1 1 15.6 7A1.1 1.1 0 1 1 13.4 7ZM15.9 10.5A1.1 1.1 0 1 1 18.1 10.5A1.1 1.1 0 1 1 15.9 10.5Z" fill="currentColor" stroke="none"/></g></g>',
  image: '<g data-l="all"><g data-l="frame"><path d="M3 7.5C3 5.643 3 4.464 3.732 3.732C4.464 3 5.643 3 7.5 3L16.5 3C18.357 3 19.536 3 20.268 3.732C21 4.464 21 5.643 21 7.5L21 16.5C21 18.357 21 19.536 20.268 20.268C19.536 21 18.357 21 16.5 21L7.5 21C5.643 21 4.464 21 3.732 20.268C3 19.536 3 18.357 3 16.5Z"/></g><g data-l="sun"><path d="M7 8.5A1.5 1.5 0 1 1 10 8.5A1.5 1.5 0 1 1 7 8.5Z"/></g><g data-l="hill"><path d="M21 15L16.5 10.5L6 21"/></g></g>',
  keyboard: '<g data-l="all"><g data-l="case"><path d="M3 10.5C3 8.643 3 7.464 3.732 6.732C4.464 6 5.643 6 7.5 6L16.5 6C18.357 6 19.536 6 20.268 6.732C21 7.464 21 8.643 21 10.5L21 13.5C21 15.357 21 16.536 20.268 17.268C19.536 18 18.357 18 16.5 18L7.5 18C5.643 18 4.464 18 3.732 17.268C3 16.536 3 15.357 3 13.5Z"/></g><g data-l="k0"><path d="M5.75 10A1 1 0 1 1 7.75 10A1 1 0 1 1 5.75 10Z" fill="currentColor" stroke="none"/></g><g data-l="k1"><path d="M9.25 10A1 1 0 1 1 11.25 10A1 1 0 1 1 9.25 10Z" fill="currentColor" stroke="none"/></g><g data-l="k2"><path d="M12.75 10A1 1 0 1 1 14.75 10A1 1 0 1 1 12.75 10Z" fill="currentColor" stroke="none"/></g><g data-l="k3"><path d="M16.25 10A1 1 0 1 1 18.25 10A1 1 0 1 1 16.25 10Z" fill="currentColor" stroke="none"/></g><g data-l="space"><path d="M8 14L16 14"/></g></g>',
  at: '<g data-l="all"><g data-l="ring"><path d="M8 12A4 4 0 1 1 16 12A4 4 0 1 1 8 12Z" pathLength="1"/></g><g data-l="tail"><path d="M16 8V13A2.5 2.5 0 0 0 21 13V12A9 9 0 1 0 16.5 19.794" pathLength="1"/></g></g>',
  chevronRight: '<g data-l="all"><g data-l="chev"><path d="M9.5 18L15.5 12L9.5 6"/></g></g>',
  rows: '<g data-l="all"><g data-l="l0"><path d="M4 5L20 5"/></g><g data-l="l1"><path d="M4 12L20 12"/></g><g data-l="l2"><path d="M4 19L20 19"/></g></g>',
  userCheck: '<g data-l="all"><g data-l="head"><path d="M8.125 7.5A3.875 3.875 0 1 1 15.875 7.5A3.875 3.875 0 1 1 8.125 7.5Z"/></g><g data-l="body"><path d="M11.501 20L6.111 20C5.497 20 5 19.503 5 18.889C5 16.741 6.741 15 8.889 15"/></g><g data-l="badge"><path d="M14 17.15L15.95 19.1L20 15.1" pathLength="1"/></g></g>',
};

const STILL_PATHS = {};

/**
 * 움직이지 않는 아이콘: 층 묶음(data-l)과 pathLength를 걷어 낸다. 목록 줄 아이콘은 150개까지 그려지는데
 * 움직이지 않으므로, 요소 수를 줄여 다시 그리기와 메모리를 아낀다.
 */
function stillPaths(name) {
  if (STILL_PATHS[name] == null) {
    const stack = [];
    STILL_PATHS[name] = ICON_PATHS[name].split(/(<g[^>]*>|<\/g>)/).map((part) => {
      if (part.startsWith('<g')) {
        // 층 이름만 단 묶음만 걷는다(opacity·mask가 붙은 묶음은 모양에 필요하다).
        const layer = /^<g data-l="[^"]*">$/.test(part);
        stack.push(layer);
        return layer ? '' : part;
      }
      if (part === '</g>') return stack.pop() ? '' : part;
      return part.replaceAll(' pathLength="1"', '');
    }).join('');
  }
  return STILL_PATHS[name];
}

/** 이름으로 SVG 문자열을 만든다. 모르는 이름이면 빈 문자열. still이면 hover 동효 층 없이 그린다. */
function icon(name, className = '', { still = false } = {}) {
  if (!ICON_PATHS[name]) return '';
  const paths = still ? stillPaths(name) : ICON_PATHS[name];
  return `<svg class="icon ${className}" data-i="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" `
    + `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

/** 활동 종류별 아이콘과 색 이름(panel.css의 .tint-*). */
const KIND_STYLE = {
  prOpened: ['pullRequest', 'green'],
  prMerged: ['merge', 'purple'],
  prClosed: ['x', 'red'],
  reviewRequested: ['userPlus', 'purple'],
  reviewApproved: ['check', 'green'],
  reviewChangesRequested: ['exclamation', 'orange'],
  reviewCommented: ['eye', 'blue'],
  comment: ['comment', 'blue'],
  push: ['arrowUp', 'teal'],
  forcePush: ['forcePush', 'orange'],
  branchCreated: ['branch', 'gray'],
};

const GROUP_STYLE = {
  newPullRequests: KIND_STYLE.prOpened,
  merges: KIND_STYLE.prMerged,
  reviews: ['eye', 'green'],
  comments: KIND_STYLE.comment,
  commits: KIND_STYLE.push,
};
