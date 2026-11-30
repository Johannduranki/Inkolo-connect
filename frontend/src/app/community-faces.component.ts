import {Component, signal} from '@angular/core';

@Component({
  selector: 'app-community-faces',
  standalone: true,
  template: `
    <div class="stories" (pointerleave)="leave($event)" (keydown.escape)="active.set(null)">
      <div class="faces" aria-label="Explore Duranki services">
        <div class="center-logo"><ng-content /></div>
        @for (story of stories; track $index) {
          <button type="button" class="face" [style.background-position]="position($index)"
            [attr.aria-label]="'Explore a service: portrait ' + ($index + 1)"
            [attr.aria-expanded]="active() === $index" aria-controls="community-story"
            (mouseenter)="show($index)" (focus)="show($index)"
            (blur)="active.set(null)" (click)="show($index)"></button>
        }
      </div>
      <div class="story-space">
        <div id="community-story" class="story" [class.visible]="active() !== null" aria-live="polite">
          @if (active() !== null) {
            <small>{{ stories[selected()][0] }}</small>
            <p>{{ stories[selected()][1] }}</p>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host{display:block;width:100%;max-width:460px;margin-inline:auto}
    .faces{position:relative;width:100%;aspect-ratio:1}
    .center-logo{position:absolute;left:12%;top:32%;width:43%;aspect-ratio:1;display:grid;place-items:center}
    .face{position:absolute;display:block;aspect-ratio:1;border:3px solid #fff;border-radius:50%;padding:0;
      background-image:url('/duranki-people-faces.png');background-size:400% 300%;background-repeat:no-repeat;
      cursor:pointer;box-shadow:0 3px 10px #001b3833;transition:transform .15s,border-color .15s}
    .face:nth-of-type(1){left:5%;top:0;width:20%}
    .face:nth-of-type(2){left:40%;top:5%;width:16%}
    .face:nth-of-type(3){left:72%;top:0;width:23%}
    .face:nth-of-type(4){left:70%;top:31%;width:18%}
    .face:nth-of-type(5){left:82%;top:52%;width:15%}
    .face:nth-of-type(6){left:0;top:76%;width:20%}
    .face:nth-of-type(7){left:30%;top:77%;width:17%}
    .face:nth-of-type(8){left:57%;top:82%;width:18%}
    .face:nth-of-type(9){left:85%;top:80%;width:14%}
    .face:nth-of-type(10){left:48%;top:23%;width:16%}
    .face:nth-of-type(11){left:3%;top:25%;width:12%}
    .face:nth-of-type(12){left:61%;top:60%;width:14%}
    .face:hover,.face[aria-expanded=true]{transform:translateY(-3px);border-color:#7ee1ce}
    .face:focus-visible{outline:3px solid #ffd568;outline-offset:4px}
    .story-space{height:112px;padding-top:16px;box-sizing:border-box}
    .story{box-sizing:border-box;min-height:90px;padding:12px 16px;background:#fff;color:#153b52;border-radius:8px;
      visibility:hidden;box-shadow:0 6px 16px #00152e22;text-align:center}
    .story.visible{visibility:visible}
    small{display:block;font-size:11px;font-weight:600;color:#426574;line-height:1.4}
    p{margin:6px 0 0;font-size:14px;line-height:1.5}
    @media(prefers-reduced-motion:reduce){.face{transition:none}}
    @media(max-width:1000px){.face{border-width:2px}.story-space{height:112px}}
  `]
})
export class CommunityFacesComponent {
  readonly active = signal<number | null>(null);
  readonly selected = signal(0);
  leave(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.active.set(null);
  }
  show(index: number): void {
    if (this.active() === index) return;
    // Pick a different message without flickering between focus and click.
    this.selected.set((this.selected() + 1 + Math.floor(Math.random() * (this.stories.length - 1))) % this.stories.length);
    this.active.set(index);
  }
  readonly stories = [
    ['Funeral Cover', 'Explore funeral cover for your family.'],
    ['Buy and Sell', 'Your next car could be a community connection.'],
    ['Wholesale', 'Explore stock for your shop.'],
    ['Community', 'Find your faith community on Duranki.'],
    ['Catch a Ride', 'Explore a ride for your next journey.'],
    ['Wallet', 'Keep your community payments in one place.'],
    ['Deliveries', 'Connect your business with delivery services.'],
    ['Buy and Sell', 'Give your pre-loved furniture a new home.'],
    ['Funeral Cover', 'Find a cover plan that suits your family.'],
    ['Wholesale', 'Discover wholesale shopping with your community.'],
    ['Trader Connect', 'Connect with traders in your community.'],
    ['Community', 'Discover what is happening in your community.']
  ];
  position(index: number): string { return `${(index % 4) * 100 / 3}% ${Math.floor(index / 4) * 50}%`; }
}
