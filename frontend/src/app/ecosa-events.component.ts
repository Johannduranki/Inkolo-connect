import { Component } from '@angular/core';

@Component({
  selector: 'app-ecosa-events',
  standalone: true,
  templateUrl: './ecosa-events.component.html',
  styleUrl: './ecosa-events.component.css'
})
export class EcosaEventsComponent {
  readonly assets = '/communities/ecosa/';
  readonly districtEvents = [
    ['District Alliance', '15 February 2026'],
    ['District YF Fundraising', '15 February 2026'],
    ['District Good Friday Service', '3-5 April 2026'],
    ['District YMCA Convention', '4 April 2026'],
    ['District YMCA Revival & Launch of Newcastle Branch', '19 April 2026'],
    ['District Conference', '15-19 July 2026'],
    ['District Appreciation Service of Rev. T. Hlomuka (CM)', '18 July 2026'],
    ['District YF - 1st Spiritual Hiking', '15 August 2026'],
    ['District W.M.M.S Conference', '16 August 2026'],
    ['DM Visitation - Endumisweni Parish', '16 August 2026'],
    ['District YMCA Revival & Uhlaselo', '18 October 2026'],
    ['District Sunday School Rally', '7 November 2026']
  ];
}
