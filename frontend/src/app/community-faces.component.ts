import {Component, signal} from '@angular/core';

@Component({
  selector: 'app-community-faces',
  standalone: true,
  template: `
    <div class="stories" (pointerleave)="leave($event)" (keydown.escape)="active.set(null)">
      <div class="faces" aria-label="Explore Duranki services">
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
    :host{display:block;width:100%;max-width:420px;margin-inline:auto}
    .faces{position:relative;width:100%;aspect-ratio:2.2}
    .face{position:absolute;display:block;aspect-ratio:1;border:3px solid #fff;border-radius:50%;padding:0;
      background-image:url('/duranki-people-faces.png');background-size:400% 300%;background-repeat:no-repeat;
      cursor:pointer;box-shadow:0 3px 10px #001b3833;transition:transform .15s,border-color .15s}
    .face:nth-child(1){left:1%;top:6%;width:16%}
    .face:nth-child(2){left:28%;top:0;width:13%}
    .face:nth-child(3){left:56%;top:9%;width:16%}
    .face:nth-child(4){left:83%;top:2%;width:14%}
    .face:nth-child(5){left:17%;top:42%;width:12%}
    .face:nth-child(6){left:38%;top:39%;width:16%}
    .face:nth-child(7){left:73%;top:44%;width:13%}
    .face:nth-child(8){left:0;top:66%;width:14%}
    .face:nth-child(9){left:25%;top:76%;width:11%}
    .face:nth-child(10){left:50%;top:78%;width:12%}
    .face:nth-child(11){left:68%;top:82%;width:11%}
    .face:nth-child(12){left:89%;top:71%;width:10%}
    .face:hover,.face[aria-expanded=true]{transform:translateY(-3px);border-color:#7ee1ce}
    .face:focus-visible{outline:3px solid #ffd568;outline-offset:4px}
    .story-space{height:124px;padding-top:28px;box-sizing:border-box}
    .story{box-sizing:border-box;min-height:90px;padding:12px 16px;background:#fff;color:#153b52;border-radius:8px;
      visibility:hidden;box-shadow:0 6px 16px #00152e22;text-align:center}
    .story.visible{visibility:visible}
    small{display:block;font-size:11px;font-weight:600;color:#426574;line-height:1.4}
    p{margin:6px 0 0;font-size:14px;line-height:1.5}
    @media(prefers-reduced-motion:reduce){.face{transition:none}}
    @media(max-width:1000px){.face{border-width:2px}.story-space{height:132px}}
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
